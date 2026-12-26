import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { COMMERCES, carteFlaques, normaleBitume } from '../rendu/textures';
import { LARGEUR_BOUTIQUE, creerBoutiques, type Boutique } from './boutiques';
import { COMMUN, calculerCarte, materiau, materiauObjet, type Source } from './commun';
import { colorer } from './geometrie';
import { Semis } from './semis';
import { creerMobilier } from './mobilier';
import { SEINE, type Piste } from './piste';
import { creerSeine } from './seine';

export type Points = { p: Vector3; c: Color; t: number; reflet: boolean }[];
const Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1);

/** Fait glisser un profil [écart, hauteur] le long du circuit. UV en mètres. */
function balayer(piste: Piste, profil: ReadonlyArray<readonly [number, number]>, pas = 2): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = Math.floor(piste.n / pas), k = profil.length, p = new Vector3();
  for (let j = 0; j <= n; j++) {
    const d = (j / n) * piste.longueur;
    let u = 0;
    profil.forEach(([e, y], i) => {
      if (i) u += Math.hypot(e - profil[i - 1][0], y - profil[i - 1][1]);
      piste.point(d, e, p);
      pos.push(p.x, y, p.z);
      uv.push(u, d);
    });
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < k - 1; i++) {
    const a = j * k + i, b = a + 1, c = a + k, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Route mouillée : lumière précalculée, reflets des lampadaires proches, fils lumineux et phares. */
function materiauRoute(demi: number, anisotropie: number) {
  const N = CONFIG.ambiance.lampesReflechies;
  return materiau({
    depthWrite: false, side: DoubleSide,
    uniforms: { grain: { value: normaleBitume(anisotropie) }, flaques: { value: carteFlaques(anisotropie) } },
    vertexShader: 'varying vec2 vS; varying vec3 vM; varying float vD; void main() { vS = uv; vM = position; vec4 m = viewMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      varying vec2 vS; varying vec3 vM; varying float vD;
      uniform sampler2D grain, flaques; uniform vec4 lampes[${N}]; uniform vec3 auto; uniform vec2 autoCap, poupe;
      void main() {
        vec3 V = normalize(cameraPosition - vM);
        float nappe = texture2D(flaques, vM.xz * .021).r * .65 + texture2D(flaques, vM.zx * .067).r * .35;
        float eau = smoothstep(.46, .64, nappe);
        float e = vS.x - ${demi.toFixed(2)}, ae = abs(e), fe = fwidth(e) + .004;
        vec3 sol = vec3(.0058, .0070, .0110) * mix(.8 + .5 * nappe, .45, eau);
        float use = .5 + .5 * nappe;
        float marque = (1. - smoothstep(.07, .07 + fe, ae)) * step(fract(vS.y / 12.), .34);
        marque = max(marque, 1. - smoothstep(.08, .08 + fe, abs(ae - ${(demi - 0.75).toFixed(2)}))) * use;
        sol = mix(sol, vec3(.15, .16, .20), marque);
        vec2 g = (texture2D(grain, vM.xz * 1.3).rg - .502) + (texture2D(grain, vM.zx * .37).rg - .502) * .5;
        vec2 rel = g * mix(.34, .03, eau);
        // Impacts de pluie : petits cercles dans les flaques proches
        if (vD < 16. && eau > .2) {
          vec2 q = vM.xz * 2.4, k = floor(q);
          float h = hash(vec3(k, 1.)), t = fract(temps * 1.3 + h * 7.);
          vec2 c = fract(q) - .5 - (vec2(h, hash(vec3(k, 2.))) - .5) * .4;
          float r = length(c);
          rel += c / (r + .01) * sin((r - t * .38) * 60.) * exp(-pow((r - t * .38) * 16., 2.)) * (1. - t) * .16 * eau * smoothstep(16., 8., vD);
        }
        vec3 N = normalize(vec3(rel.x, 1., rel.y));
        vec3 L = lumiere(vM.xz);
        vec3 c = sol * (vec3(.40, .50, 1.05) + L * 13.);

        // Reflets détaillés des lampadaires (GGX simplifié) : ils s'étirent vers la caméra
        float ru = mix(.36, .13, eau), a2 = ru * ru * ru * ru, nv = max(dot(N, V), .02);
        float spec = 0.;
        for (int i = 0; i < ${N}; i++) {
          vec3 l = lampes[i].xyz - vM;
          float d2 = dot(l, l); l *= inversesqrt(d2);
          vec3 H = normalize(l + V);
          float nh = max(dot(N, H), 0.), k = nh * nh * (a2 - 1.) + 1.;
          float F = .04 + .96 * pow(1. - max(dot(V, H), 0.), 5.);
          spec += lampes[i].w * a2 / (k * k) * F * max(dot(N, l), 0.) / ((nv + ru * .5) * (max(dot(N, l), 0.) + ru * .5) * d2);
        }
        c += ambre * min(spec * 21., 9.);

        // Ciel et façades dans le film d'eau
        float F = .03 + .97 * pow(1. - nv, 5.), Ry = reflect(-V, N).y;
        c += mix(vec3(.050, .036, .046) + L * .05, vec3(.016, .022, .055), smoothstep(0., .45, Ry)) * F * mix(.55, 1., eau);

        // Fils lumineux des parapets : lueur, puis trait réfléchi dans l'eau
        float bord = ${demi.toFixed(2)} - ae;
        vec3 fil = e < 0. ? magenta : cyan;
        c += fil * (.10 * pow(max(1. - bord / 2.8, 0.), 2.6) + .05 * exp(-bord * 1.1) * eau + .55 * exp(-pow((bord - .62) * 7., 2.)) * F * (.3 + eau));

        // Phares : deux faisceaux doux posés sur la chaussée
        vec2 r = vM.xz - auto.xz;
        float av = dot(r, autoCap), la = dot(r, vec2(autoCap.y, -autoCap.x));
        if (av > 1.8) {
          float o = .55 + av * .17;
          float p = exp(-pow((la - .6) / o, 2.)) + exp(-pow((la + .6) / o, 2.));
          float i = p * smoothstep(1.8, 7., av) * exp(-av * .055) * auto.y;
          c += vec3(.75, .88, 1.) * i * (sol * 9. + .020 * (1. + g.x * 5.) * (1. - eau * .55));
        }
        // Poupe de la voiture : feux et flammes réfléchis, étirés par le grain de l'eau
        if (av < -2.2 && av > -11. && abs(la) < 3.) {
          // Relief lu en long, dans l'axe de la voiture : le reflet devient une traînée
          vec2 gros = (texture2D(grain, vec2(la * .30, av * .030), 2.).rg - .502) * vec2(.10, .12);
          vec3 R = reflect(-V, normalize(vec3(rel.x * .22 + gros.x, 1., rel.y * .22 + gros.y)));
          float Rz = dot(R.xz, autoCap), Rx = dot(R.xz, vec2(autoCap.y, -autoCap.x));
          if (Rz > .05) {
            float t = (-2.25 - av) / Rz, y = R.y * t, x = la + Rx * t;
            float large = smoothstep(1.1, .55, abs(x)), k = (.35 + .65 * eau) * min(F * 5. + .22, 1.);
            vec3 r = vec3(.85, .02, .05) * poupe.x * exp(-pow((y - .72) / .26, 2.)) + vec3(.22, .008, .02) * exp(-abs(y - .72) * 3.);
            r += vec3(.35, .55, 1.6) * poupe.y * (exp(-pow((abs(x) - .34) * 5., 2.)) * exp(-pow((y - .42) / .22, 2.))) * 2.2;
            c = mix(c, r, large * k * smoothstep(1.35, .9, y) * .55);
          }
        }
        c += ondeSol(vM.xz) * (.55 + .45 * eau + rel.x * 2.) * .8;
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  });
}

/** Parapet de pierre et trottoir pavé, d'un seul tenant. */
function materiauTrottoir(cote: number) {
  return materiau({
    side: DoubleSide,
    vertexShader: 'varying vec2 vS; varying vec3 vM; varying float vD; void main() { vS = uv; vM = position; vec4 m = viewMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      varying vec2 vS; varying vec3 vM; varying float vD;
      void main() {
        vec3 onde2 = ondeSol(vM.xz), fil = ${cote > 0 ? 'cyan' : 'magenta'} + onde2 * 2., L = lumiere(vM.xz) + onde2 * .35, c;
        float net = clamp(1.5 - vD * .025, 0., 1.);
        if (vS.x < 1.9) {
          float bloc = step(.985, abs(fract(vS.y / 2.4) - .5) * 2.) * net;
          c = vec3(.105, .100, .110) * (.8 + .3 * hash(vec3(floor(vS.y / 2.4), 1., 1.))) * (1. - .6 * bloc) * (vec3(.10, .12, .22) + L * .75);
          float d = abs(vM.y - .625);
          if (vS.x < .80) {
            c += fil * (1.9 * (1. - smoothstep(.022, .022 + fwidth(vM.y), d)) + .16 * exp(-d * 9.));
          }
        } else {
          vec2 p = vM.xz * vec2(1.25, 1.25);
          p.x += .5 * mod(floor(p.y), 2.);
          vec2 j = abs(fract(p) - .5);
          float dalle = hash(vec3(floor(p), 4.));
          float joint = smoothstep(.455, .49, max(j.x, j.y)) * net;
          c = vec3(.088, .088, .100) * (.72 + .5 * dalle) * (1. - .55 * joint) * (vec3(.10, .13, .26) + L * .95);
          vec3 V = normalize(cameraPosition - vM);
          float F = pow(1. - V.y, 5.);
          c += (L * .30 + vec3(.018, .022, .05)) * F * (.35 + .65 * dalle) * (1. - joint);
        }
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  });
}

/** Points lumineux toujours face caméra. Sous le sol, étirés, ils simulent le reflet mouillé. */
function halos(points: Points, taille: number, force: number, reflet: boolean) {
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { taille: { value: taille }, force: { value: force }, brume: { value: CONFIG.ambiance.densiteBrume } },
    vertexShader: /* glsl */ `
      varying vec2 q; varying vec3 c; varying float a; uniform float taille, brume;
      void main() {
        q = position.xy * 2.; c = instanceColor;
        float t = taille * instanceMatrix[0][0];
        vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.);
        float dist = -p.z;
        a = exp(-dist * brume * .8) * smoothstep(1., 9., dist);
        ${reflet ? 'p.xy += position.xy * vec2(t * .42, t * 3.2);' : 'p.xy += position.xy * t * (1. + dist * .006);'}
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 q; varying vec3 c; varying float a; uniform float force;
      void main() {
        float r = length(q);
        ${reflet
          ? 'float v = pow(max(0., 1. - abs(q.x)), 2.5) * pow(max(0., 1. - abs(q.y)), 1.6);'
          : 'float v = pow(max(0., 1. - r), 2.6) * .55 + .012 / (r * r + .012) * max(0., 1. - r);'}
        gl_FragColor = vec4(c * v * a * force, 1.);
      }`,
  });
  const i = new InstancedMesh(new PlaneGeometry(1, 1), m, points.length), mat = new Matrix4();
  points.forEach(({ p, c, t }, k) => {
    i.setMatrixAt(k, mat.makeScale(t, t, t).setPosition(p.x, reflet ? -p.y : p.y, p.z));
    i.setColorAt(k, c);
  });
  i.frustumCulled = false;
  i.renderOrder = reflet ? 1 : 6;
  return i;
}

/** Façades haussmanniennes : travées, balcons, corniche, combles en zinc inclinés. */
function materiauFacade() {
  return materiau({
    vertexShader: /* glsl */ `
      attribute vec4 gabarit;
      varying vec3 vP, vN, vNm; varying vec4 vG; varying float dist; varying vec3 vL;
      void main() {
        vG = gabarit; vN = normal;
        vec3 u = position;
        // L'anneau central devient la corniche ; au-dessus, le comble se resserre.
        float y = u.y < -.4 ? 0. : u.y < .4 ? vG.y - 4.2 : vG.y;
        vec2 xz = u.xz * vG.xz - sign(u.xz) * (u.y > .4 ? 1.5 : 0.);
        vP = vec3(xz.x, y, xz.y);
        vec4 w = instanceMatrix * vec4(vP, 1.);
        vNm = normalize(mat3(instanceMatrix) * normal);
        vL = lumiere(w.xz + vNm.xz * 3.);
        vec4 m = viewMatrix * w; dist = -m.z;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vN, vNm; varying vec4 vG; varying float dist; varying vec3 vL;
      void main() {
        float haut = vG.y, y = vP.y;
        float flanc = abs(vN.x) > .5 ? 1. : 0.;
        float x = flanc > .5 ? vP.z + vG.z * .5 : vP.x + vG.x * .5;
        vec3 pierre = mix(vec3(.052, .054, .076), vec3(.070, .062, .070), hash(vec3(vG.w)));
        pierre *= .75 + .35 * abs(vNm.x);
        vec3 c = pierre + (ambre * .085 + vL * .045) * exp(-y * .20) + ambre * .012;
        if (vN.y > .5) c = vec3(.012, .016, .030);
        else {
          float rdc = 4.6, etage = 3.15, travee = 2.5;
          float comble = haut - 4.2;
          float n = floor((y - rdc) / etage), fy = fract((y - rdc) / etage) * etage;
          float t = floor(x / travee), fx = abs(fract(x / travee) - .5) * travee;
          vec3 cle = vec3(t, n, vG.w + flanc * 9.);
          float net = clamp(1.6 - dist * .006, 0., 1.);
          if (y < rdc) c *= .55 + .25 * step(.06, abs(fract(y / .55) - .5)) ;
          else if (y > comble) {
            c = vec3(.030, .039, .064) * (.8 + .3 * step(.5, fract(x * 1.6))) * (1. + .5 * smoothstep(1., 4., y - comble));
            float lucarne = step(fx, .55) * step(.7, y - comble) * step(y - comble, 2.5);
            float cadre = step(fx, .72) * step(.5, y - comble) * step(y - comble, 2.75);
            c = mix(c, pierre * 1.1, cadre);
            c = mix(c, hash(cle) > .7 ? ambre * .75 : vec3(.012, .016, .03), lucarne);
          } else {
            float fen = step(fx, .60) * step(.35, fy) * step(fy, 2.55);
            float cadre = step(fx, .78) * step(.25, fy) * step(fy, 2.75);
            float r = hash(cle);
            vec3 l = r > .78 ? mix(ambre, vec3(1., .78, .5), hash(cle + 4.)) * (.35 + .85 * hash(cle + 7.)) * (.75 + .35 * smoothstep(.4, 2.4, fy)) : vec3(.010, .014, .028);
            // Rideaux
            l *= 1. - .45 * step(.36 + .15 * hash(cle + 2.), fx) * step(.78, r);
            l *= .75 + .25 * smoothstep(.02, .06, fx);
            c = mix(c, c * 1.35, cadre * net);
            c = mix(c, l, fen);
            // Garde-corps et balcons filants aux 2e et 5e étages
            float filant = (n == 1. || n == 4.) ? 1. : step(fx, .74);
            float fer = step(fy, .95) * filant * (.55 + .45 * step(.5, fract(x * 5.))) * net;
            c = mix(c, vec3(.006, .008, .014), fer * .8);
            c *= 1. - .35 * step(fy, .12) * net;
          }
          c += pierre * .9 * step(abs(y - comble), .22);
          c += pierre * .6 * step(abs(y - rdc), .14);
        }
        gl_FragColor = vec4(brumer(c, dist), 1.);
      }`,
  });
}

interface Immeuble { p: Vector3; cap: number; g: [number, number, number, number]; cote: number; rue: boolean }

function placerImmeubles(piste: Piste) {
  const r = hasard(77), p = new Vector3();
  const recul = piste.demiLargeur + 9;
  const places: Immeuble[] = [];
  // Deux rangées : la rue, puis des volumes plus hauts et lointains pour la silhouette.
  for (const [rangee, pas] of [[0, 17], [1, 30]] as const) for (const cote of [1, -1]) {
    for (let d = 0; d < piste.longueur; d += pas) {
      const prof = 13 + r() * 3;
      const l = pas + 1.5 + rangee * 12, h = (rangee ? 25 + r() * 15 : 19 + Math.floor(r() * 3) * 3.15);
      const e = cote * (recul + prof / 2 + rangee * 48 + r() * 0.8);
      const graine = r() * 90;
      piste.point(d, e, p);
      const rep = piste.reperer(p.x, p.z);
      const dist = Math.hypot(p.x - piste.x[rep.indice], p.z - piste.z[rep.indice]);
      if (dist < recul + prof / 2 - 1 || dist < recul + l * 0.42) continue;
      // Rien dans le fleuve, ni sur le débouché du pont
      if (p.x - prof / 2 - 2 < SEINE.rive || (p.x < 60 && Math.abs(p.z - SEINE.pont) < SEINE.pontDemi + l / 2 + .5)) continue;
      if (places.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < (rangee ? 24 : 11))) continue;
      const i = Math.floor(d / piste.pas) % piste.n;
      places.push({ p: p.clone(), cap: Math.atan2(piste.tx[i], piste.tz[i]), g: [prof, h, l, graine], cote, rue: !rangee });
    }
  }
  // Rive d'en face
  for (let z = -330; z < 330; z += 20) {
    if (Math.abs(z - SEINE.pont) < 18) continue;
    places.push({ p: new Vector3(SEINE.autreRive - 17 - r() * 2, 0, z), cap: 0, g: [15, 19 + Math.floor(r() * 3) * 3.15, 20.4, r() * 90], cote: -1, rue: false });
  }
  return places;
}

export class Decor {
  readonly groupe = new Group();
  private readonly lampes: Vector3[] = [];
  private readonly semis: Semis[] = [];
  private readonly avant = new Vector3();
  private readonly proches: { p: Vector3; d: number }[] = [];

  constructor(piste: Piste, anisotropie: number) {
    const g = this.groupe, w = piste.demiLargeur;
    const points: Points = [], sources: Source[] = [];
    const ajouter = (geo: BufferGeometry, mat: ConstructorParameters<typeof Mesh>[1], ordre = 0) => {
      const m = new Mesh(geo, mat);
      m.renderOrder = ordre;
      m.frustumCulled = false;
      g.add(m);
      return m;
    };

    // Le sol n'écrit pas de profondeur : les reflets placés « sous » lui restent visibles.
    const terre = materiau({
      depthWrite: false,
      vertexShader: 'varying vec3 vM; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: 'varying vec3 vM; varying float vD; void main() { gl_FragColor = vec4(brumer(vec3(.007, .008, .015) + lumiere(vM.xz) * .02, vD), 1.); }',
    });
    ajouter(new PlaneGeometry(1200, 2000).rotateX(-Math.PI / 2).translate(SEINE.rive + 600, -.02, 0), terre, -12);
    ajouter(new PlaneGeometry(900, 2000).rotateX(-Math.PI / 2).translate(SEINE.autreRive - 450, 0, 0), terre, -12);
    ajouter(balayer(piste, [[-w, 0], [w, 0]]), materiauRoute(w, anisotropie), -10);
    for (const s of [1, -1]) ajouter(balayer(piste, ([[w, 0], [w, .78], [w + .06, .84], [w + .40, .84], [w + .46, .78], [w + .46, .16], [w + 9, .16]] as const)
      .map(([e, y]) => [e * s, y] as const)), materiauTrottoir(s));

    this.poserLampadaires(piste, points, sources);
    this.poserChevrons(piste);

    // Immeubles, puis leurs boutiques côté rue
    const immeubles = placerImmeubles(piste), r = hasard(9), boutiques: Boutique[] = [], toits: { p: Vector3; cap: number }[] = [];
    let precedent = -1;
    for (const b of immeubles) {
      const sin = Math.sin(b.cap), cos = Math.cos(b.cap);
      const local = (x: number, y: number, z: number) => new Vector3(b.p.x + x * cos + z * sin, y, b.p.z - x * sin + z * cos);
      for (const z of [-.28, .3]) if (r() < .8) toits.push({ p: local(0, b.g[1] - .3, z * b.g[2]), cap: b.cap + Math.PI / 2 });
      if (!b.rue) continue;
      const n = Math.floor(b.g[2] / (LARGEUR_BOUTIQUE + .5));
      for (let i = 0; i < n; i++) {
        let type = Math.floor(r() * COMMERCES.length);
        if (type === precedent) type = (type + 5) % COMMERCES.length;
        precedent = type;
        boutiques.push({ p: local(-b.cote * (b.g[0] / 2 + .14), .16, (i - (n - 1) / 2) * (b.g[2] / n)), angle: b.cap - b.cote * Math.PI / 2, type, ouverte: r() < .8, graine: r() });
      }
    }
    const geo = new BoxGeometry(1, 1, 1, 1, 2, 1);
    const quat = new Quaternion();
    const blocs = new Semis(geo, materiauFacade(), immeubles.map((q) => new Matrix4().compose(q.p, quat.setFromAxisAngle(Y, q.cap), UN)), {
      rayon: 28,
      attribut: { nom: 'gabarit', taille: 4, valeurs: immeubles.flatMap((q) => q.g) },
    });
    const rez = creerBoutiques(boutiques, anisotropie, points, sources);
    this.semis.push(blocs, ...rez.semis, ...creerMobilier(piste, boutiques, toits, sources));
    for (const x of this.semis) g.add(x.groupe);
    g.add(rez.groupe, creerSeine(anisotropie, points, sources));
    g.add(halos(points, 5.2, .5, false), halos(points.filter((p) => p.reflet), 3.4, .5, true));
    calculerCarte(piste, sources);

    // Ligne de départ
    const damier = materiau({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 q; varying vec3 vL; void main() { q = uv; vec4 w = modelMatrix * vec4(position, 1.); vL = lumiere(w.xz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying vec2 q; varying vec3 vL; void main() { vec2 c = floor(q * vec2(34., 4.)); gl_FragColor = vec4(vec3(.055, .062, .085) + vL * .11, mod(c.x + c.y, 2.) * .8); }',
    });
    const ligne = ajouter(new PlaneGeometry(piste.definition.largeur - 1.6, 2).rotateX(-Math.PI / 2), damier, 0);
    ligne.position.copy(piste.point(0, 0)).setY(.012);
    ligne.rotation.y = Math.atan2(piste.tx[0], piste.tz[0]);
  }

  private poserLampadaires(piste: Piste, points: Points, sources: Source[]) {
    const n = Math.round(piste.longueur / CONFIG.ambiance.espacementLampadaires / 2) * 2;
    const q = new Quaternion(), p = new Vector3(), places: Matrix4[] = [], c = new Color(CONFIG.palette.ambre);
    for (let i = 0; i < n; i++) {
      const d = (i / n) * piste.longueur, cote = i % 2 ? 1 : -1;
      const k = Math.floor(d / piste.pas) % piste.n, cap = Math.atan2(piste.tx[k], piste.tz[k]);
      piste.point(d, cote * (piste.demiLargeur + 1.1), p);
      if (p.x < 30 && Math.abs(p.z - SEINE.pont) < SEINE.pontDemi + 3) continue;
      places.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap + (cote < 0 ? Math.PI : 0)), UN));
      const l = piste.point(d, cote * (piste.demiLargeur - .95)).setY(7.0).clone();
      this.lampes.push(l);
      points.push({ p: l, c, t: 1, reflet: true });
      sources.push({ x: l.x, z: l.z, couleur: c, force: 1, hauteur: 7 });
    }
    const fer = 0x2a303e;
    const geo = mergeGeometries([
      colorer(new CylinderGeometry(.05, .09, 6.6, 10).translate(0, 3.3, 0), fer),
      colorer(new CylinderGeometry(.15, .19, .9, 10).translate(0, .45, 0), fer),
      colorer(new CylinderGeometry(.03, .04, 2.0, 8).rotateZ(Math.PI / 2 - .28).translate(-.93, 6.85, 0), fer),
      colorer(new BoxGeometry(.9, .07, .26).translate(-2.05, 7.12, 0), fer),
      colorer(new BoxGeometry(.8, .03, .2).translate(-2.05, 7.08, 0), CONFIG.palette.ambre, 7),
    ])!;
    this.semis.push(new Semis(geo, materiauObjet(), places, { rayon: 4, portee: 420 }));
  }

  /** Flèches lumineuses à l'extérieur des virages serrés : on lit la trajectoire de loin. */
  private poserChevrons(piste: Piste) {
    const places: Matrix4[] = [], q = new Quaternion(), p = new Vector3();
    for (let i = 0; i < piste.n; i += 7) {
      const k = piste.courbure[i];
      if (Math.abs(k) < 1 / 95) continue;
      const cote = -Math.sign(k);
      piste.point(i * piste.pas, cote * (piste.demiLargeur + .22), p).setY(1.42);
      const cap = Math.atan2(piste.tx[i], piste.tz[i]);
      const x = new Matrix4().compose(p, q.setFromAxisAngle(Y, cap + (cote > 0 ? -Math.PI / 2 : Math.PI / 2)), UN);
      if (cote < 0) x.multiply(new Matrix4().makeScale(-1, 1, 1));
      places.push(x);
    }
    const inst = new InstancedMesh(new PlaneGeometry(1.7, 1), new ShaderMaterial({
      side: DoubleSide, uniforms: { c: { value: new Color(CONFIG.palette.ambre) } },
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 q; uniform vec3 c;
        void main() {
          vec2 p = (q - .5) * vec2(1.7, 1.);
          float d = abs(p.x + abs(p.y) * .8 - .18);
          float f = fwidth(d);
          float v = (1. - smoothstep(.13 - f, .13 + f, d)) * step(abs(p.y), .38);
          gl_FragColor = vec4(mix(vec3(.010, .012, .020), c * 2.1, v), 1.);
        }`,
    }), places.length);
    places.forEach((x, i) => inst.setMatrixAt(i, x));
    inst.frustumCulled = false;
    this.groupe.add(inst);
  }

  /** Choisit les lampadaires dont le reflet est détaillé ; `lampes` reçoit aussi leur intensité. */
  mettreAJour(centre: Vector3, camera: PerspectiveCamera) {
    const f = camera.getWorldDirection(this.avant), sol = Math.hypot(f.x, f.z) || 1;
    // L'ouverture au sol s'élargit quand la caméra penche ou s'incline.
    const k = (Math.tan(camera.fov * Math.PI / 360) * Math.max(camera.aspect, 1) * 1.08) / sol;
    for (const s of this.semis) s.mettreAJour(camera, f.x / sol, f.z / sol, k);
    const l = this.proches;
    let n = 0;
    for (const p of this.lampes) {
      const d = Math.hypot(p.x - centre.x, p.z - centre.z);
      if (d > 95) continue;
      // Réutilise les objets : aucune mémoire allouée en course.
      const o = (l[n] ??= { p, d });
      o.p = p; o.d = d; n++;
    }
    for (let k = n; k < l.length; k++) l[k].d = 1e9;
    l.sort((a, b) => a.d - b.d);
    // L'intensité s'annule au rang suivant : un reflet change de lampe sans clignoter.
    const lampes = COMMUN.lampes.value, limite = Math.min(l[lampes.length]?.d ?? 95, 95);
    lampes.forEach((v, i) => {
      const s = l[i];
      if (s && s.d < 95) v.set(s.p.x, s.p.y, s.p.z, Math.min(1, Math.max(0, (limite - s.d) / 14)));
      else v.w = 0;
    });
  }
}
