import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, FloatType, Group,
  InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, RedFormat, Vector3, Vector4, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { COMMERCES, carteFlaques, normaleBitume } from '../rendu/textures';
import { LARGEUR_BOUTIQUE, creerBoutiques, type Boutique } from './boutiques';
import { COMMUN, SOL, calculerCarte, materiau, materiauObjet, type Source } from './commun';
import { colorer } from './geometrie';
import { Semis } from './semis';
import { creerMobilier } from './mobilier';
import { creerMontmartre, lanterne } from './montmartre';
import { GLSL_TUNNEL, creerPeripherique, immeublesRapides, tunnelsGLSL } from './peripherique';
import { PARVIS, Relief, SEINE, type Piste } from './piste';
import { creerSeine } from './seine';
import { GLSL_TOUR, LUEUR, creerTour } from './tour';
import { FOND } from './ciel';

export type Points = { p: Vector3; c: Color; t: number; reflet: boolean }[];
const Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1);

/** Fait glisser un profil [écart, hauteur] le long du circuit, ou de `de` à `a` mètres. UV en mètres. */
export function balayer(piste: Piste, profil: ReadonlyArray<readonly [number, number]>, pas = 2, de = 0, a = piste.longueur): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], rail: number[] = [];
  const n = Math.max(1, Math.floor((a - de) / piste.pas / pas)), k = profil.length, p = new Vector3();
  for (let j = 0; j <= n; j++) {
    const d = de + (j / n) * (a - de), c = Math.floor(d / piste.pas) % piste.n;
    let u = 0;
    profil.forEach(([e, y], i) => {
      if (i) u += Math.hypot(e - profil[i - 1][0], y - profil[i - 1][1]);
      piste.point(d, e, p);
      pos.push(p.x, y, p.z);
      uv.push(u, d);
      rail.push(e, piste.tx[c], piste.tz[c]);
    });
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < k - 1; i++) {
    const a = j * k + i, b = a + 1, c = a + k, e = c + 1;
    idx.push(a, c, b, b, c, e);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  // Écart à l'axe et direction de la piste, pour les reflets calculés dans son repère
  g.setAttribute('rail', new Float32BufferAttribute(rail, 3));
  g.setIndex(idx);
  return g;
}

/** Route mouillée : lumière précalculée, reflets des lampadaires proches, fils lumineux et phares. */
function materiauRoute(demi: number, anisotropie: number, relief: boolean, paves: boolean, tunnels: Vector4 | null, tour: boolean) {
  const N = CONFIG.ambiance.lampesReflechies;
  return materiau({
    depthWrite: relief, side: DoubleSide,
    uniforms: { grain: { value: normaleBitume(anisotropie) }, flaques: { value: carteFlaques(anisotropie) }, ...(tunnels ? { tunnels: { value: tunnels } } : {}), ...(tour ? LUEUR : {}) },
    vertexShader: (tunnels ? 'attribute vec3 rail; varying vec2 vT; ' : '') + 'varying vec2 vS; varying vec3 vM; varying float vD; void main() { vS = uv; vM = position; ' + (tunnels ? 'vT = rail.yz; ' : '') + 'vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projeterSol(m); }',
    fragmentShader: (tunnels ? GLSL_TUNNEL + 'varying vec2 vT;' : '') + (tour ? GLSL_TOUR : '') + /* glsl */ `
      varying vec2 vS; varying vec3 vM; varying float vD;
      uniform sampler2D grain, flaques; uniform vec4 lampes[${N}]; uniform float nbLampes; uniform vec3 auto; uniform vec2 autoCap, poupe;
      void main() {
        vec3 V = normalize(oeil - vM);
        float nappe = texture2D(flaques, vM.xz * .021).r * .65 + texture2D(flaques, vM.zx * .067).r * .35;
        float eau = smoothstep(.46, .64, nappe);
        ${tunnels ? 'float T = dansTunnel(vS.y); eau *= 1. - .8 * T;' : ''}
        float e = vS.x - ${demi.toFixed(2)}, ae = abs(e), fe = fwidth(e) + .004;
        vec3 sol = vec3(.0058, .0070, .0110) * mix(.8 + .5 * nappe, .45, eau);
        float use = .5 + .5 * nappe;
        ${paves ? '' : tunnels ? 'float voie = abs(fract(e / 4.) - .5) * 4.; float marque = (1. - smoothstep(.07, .07 + fe, 2. - voie)) * step(ae, 9.) * step(fract(vS.y / 12.), .34);' : 'float marque = (1. - smoothstep(.07, .07 + fe, ae)) * step(fract(vS.y / 12.), .34);'}
        ${paves ? 'float marque =' : 'marque ='} max(${paves ? '0.' : 'marque'}, 1. - smoothstep(.08, .08 + fe, abs(ae - ${(demi - 0.75).toFixed(2)}))) * use;
        sol = mix(sol, vec3(.15, .16, .20), marque);
        vec2 g = (texture2D(grain, vM.xz * 1.3).rg - .502) + (texture2D(grain, vM.zx * .37).rg - .502) * .5;
        vec2 rel = g * mix(.34, .03, eau);
        ${paves ? `
        // Pavés posés en écailles : chaque pierre est bombée, le joint garde l'eau
        vec2 pv = vec2(vS.x / .34, (vS.y + .42 * cos(vS.x * 2.05)) / .24);
        pv.x += .5 * mod(floor(pv.y), 2.);
        vec2 pq = fract(pv) - .5, pk = floor(pv);
        float pres = smoothstep(34., 7., vD), pr = hash(vec3(pk, 3.));
        float joint = smoothstep(.34, .49, max(abs(pq.x), abs(pq.y))) * pres;
        float arc = .5 + .5 * cos((vS.y + .42 * cos(vS.x * 2.05)) * 2.62);
        sol *= (1. + (.75 * pr - .25) * pres) * (1. - .72 * joint) * (.80 + .35 * arc);
        // Repère piste (u, d) vers monde : la pierre garde son relief dans les virages
        vec2 du = vec2(dFdx(vS.x), dFdy(vS.x)), mx = vec2(dFdx(vM.x), dFdy(vM.x)), mz = vec2(dFdx(vM.z), dFdy(vM.z));
        float dt = mx.x * mz.y - mx.y * mz.x;
        vec2 cu = abs(dt) > 1e-9 ? vec2(du.x * mz.y - du.y * mz.x, du.y * mx.x - du.x * mx.y) / dt : vec2(1., 0.);
        cu /= max(length(cu), .2);
        vec2 bombe = pq * pq * pq * 4.2 + (vec2(pr, hash(vec3(pk, 7.))) - .5) * .16;
        rel = rel * .6 + (cu * bombe.x + vec2(-cu.y, cu.x) * bombe.y) * pres * mix(1., .38, eau);` : ''}
        // Impacts de pluie : petits cercles dans les flaques proches
        if (nbLampes > 2.5 && vD < 16. && eau > .2${tunnels ? ' && T < .5' : ''}) {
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
          if (float(i) >= nbLampes) break;
          vec3 l = lampes[i].xyz - vM;
          float d2 = dot(l, l); l *= inversesqrt(d2);
          vec3 H = normalize(l + V);
          float nh = max(dot(N, H), 0.), k = nh * nh * (a2 - 1.) + 1.;
          float F = .04 + .96 * pow(1. - max(dot(V, H), 0.), 5.);
          spec += lampes[i].w * a2 / (k * k) * F * max(dot(N, l), 0.) / ((nv + ru * .5) * (max(dot(N, l), 0.) + ru * .5) * d2);
        }
        c += ambre * min(spec * 21., 9.)${tunnels ? ' * (1. - T)' : ''};

        // Ciel et façades dans le film d'eau
        float F = .03 + .97 * pow(1. - nv, 5.), Ry = reflect(-V, N).y;
        c += mix(vec3(.050, .036, .046) + L * .05, vec3(.016, .022, .055), smoothstep(0., .45, Ry)) * F * mix(.55, 1., eau);

        ${tunnels ? `
        if (T > 0.) {
          // En tunnel, la chaussée renvoie les rampes du plafond ou, au ras des murs, leur carrelage
          vec3 tg = normalize(vec3(vT.x, 0., vT.y)), ga = vec3(tg.z, 0., -tg.x), k = teinteTunnel(vS.y);
          vec3 Rt = reflect(-V, normalize(vec3(rel.x * .10, 1., rel.y * .10)));
          float ry = max(Rt.y, .015), rl = dot(Rt, ga), t = 6.4 / ry, eh = e + rl * t, mur = ${(demi + .5).toFixed(2)};
          vec3 refl = k * rampes(eh, vS.y + dot(Rt, tg) * t, .30 + min(t * .02, 2.5)) * 3.2;
          if (abs(eh) > mur) { float ym = ry * (mur - abs(e)) / max(abs(rl), 1e-3); refl = k * .16 * smoothstep(0., 5., ym) + (rl > 0. ? cyan : magenta) * .38 * exp(-pow((ym - 4.4) * 1.3, 2.)); }
          vec3 ct = sol * (k * (5. + 2.5 * cos(6.28318 * (vS.y / 12. - .5))) + .3) + refl * min(F * 1.7 + .05, 1.);
          c = mix(c, ct, T);
        }` : ''}
        ${tour ? `// La tour, étirée par le grain de l'eau : des pieds sous l'horizon jusqu'au sommet près de la voiture
        c += refletTour(vM, reflect(-V, normalize(vec3(rel.x * .30, 1., rel.y * .30))), mix(.05, .016, eau)) * (F * 1.5 + .035) * (.42 + .75 * eau);` : ''}
        ${tunnels ? `// Voie rapide : la ville entière se reflète dans le film d'eau, en longues traînées
        c += (1. - T) * F * (.35 + .65 * eau) * (ambre * .16 + vec3(.05, .06, .12)) * exp(-Ry * 5.);` : ''}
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
        gl_FragColor = vec4(${tunnels ? 'mix(brumer(c, vD), mix(teinteTunnel(vS.y) * .045 + brume * .3, c, exp(-vD * .0042)), T)' : 'brumer(c, vD)'}, 1.);
      }`,
  });
}

/** Parapet de pierre et trottoir pavé, d'un seul tenant. */
function materiauTrottoir(cote: number) {
  return materiau({
    side: DoubleSide,
    vertexShader: 'varying vec2 vS; varying vec3 vM; varying float vD; void main() { vS = uv; vM = position; vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projectionMatrix * m; }',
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
          vec3 V = normalize(oeil - vM);
          float F = pow(1. - V.y, 5.);
          c += (L * .30 + vec3(.018, .022, .05)) * F * (.35 + .65 * dalle) * (1. - joint);
        }
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  });
}

/** Points lumineux toujours face caméra. Sous le sol, étirés, ils simulent le reflet mouillé. */
export function halos(points: Points, taille: number, force: number, reflet: boolean) {
  const m = materiau({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { taille: { value: taille }, force: { value: force } },
    vertexShader: /* glsl */ `
      varying vec2 q; varying vec3 c; varying float a; uniform float taille;
      void main() {
        q = position.xy * 2.; c = instanceColor;
        float t = taille * instanceMatrix[0][0];
        vec4 p = viewMatrix * monter(vec4(instanceMatrix[3].xyz, 1.));
        float dist = -p.z;
        a = exp(-dist * densite * .8) * smoothstep(1., 9., dist);
        ${reflet ? 'p.xy += position.xy * vec2(t * .42, t * 3.2);' : 'p.xy += position.xy * t * (1. + dist * .006);'}
        gl_Position = projectionMatrix * p;
        ${reflet ? 'gl_Position = enSurface(gl_Position, instanceMatrix[3].xyz);' : ''}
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
        float y = u.y < -.4 ? -6. * relief : u.y < .4 ? vG.y - 4.2 : vG.y;
        vec2 xz = u.xz * vG.xz - sign(u.xz) * (u.y > .4 ? 1.5 : 0.);
        vP = vec3(xz.x, y, xz.y);
        vec4 w = instanceMatrix * vec4(vP, 1.);
        vNm = normalize(mat3(instanceMatrix) * normal);
        vL = lumiere(w.xz + vNm.xz * 3.);
        w.y += hauteur(instanceMatrix[3].xz);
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
        vec3 c = pierre + (ambre * .085 + vL * .045) * exp(-max(y, 0.) * .20) + ambre * .012;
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

export interface Immeuble { p: Vector3; cap: number; g: [number, number, number, number]; cote: number; rue: boolean }

function placerImmeubles(piste: Piste) {
  if (piste.definition.rapide) return immeublesRapides(piste);
  const r = hasard(77), p = new Vector3(), { quai, tour, reserves = [] } = piste.definition;
  const reserve = (l: number) => reserves.some(([x0, z0, x1, z1]) => p.x > x0 - l && p.x < x1 + l && p.z > z0 - l && p.z < z1 + l);
  const recul = piste.demiLargeur + 9;
  const places: Immeuble[] = [];
  // Deux rangées : la rue, puis des volumes plus hauts et lointains pour la silhouette.
  for (const [rangee, pas] of [[0, 17], [1, 30]] as const) for (const cote of [1, -1]) {
    for (let d = 0; d < piste.longueur; d += pas) {
      const prof = 13 + r() * 3;
      const l = pas + 1.5 + rangee * 12, h = quai || tour ? (rangee ? 25 + r() * 15 : 19 + Math.floor(r() * 3) * 3.15) : (rangee ? 15 + r() * 8 : 12.7 + Math.floor(r() * 3) * 3.15);
      const e = cote * (recul + prof / 2 + rangee * 48 + r() * 0.8);
      const graine = r() * 90;
      piste.point(d, e, p);
      const rep = piste.reperer(p.x, p.z);
      const dist = Math.hypot(p.x - piste.x[rep.indice], p.z - piste.z[rep.indice]);
      if (dist < recul + prof / 2 - 1 || dist < recul + l * 0.42) continue;
      // Rien dans le fleuve, ni sur le débouché du pont
      if (quai ? p.x - prof / 2 - 2 < SEINE.rive || (p.x < 60 && Math.abs(p.z - SEINE.pont) < SEINE.pontDemi + l / 2 + .5) : reserve(l * .5)) continue;
      if (places.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < (rangee ? 24 : 11))) continue;
      const i = Math.floor(d / piste.pas) % piste.n;
      places.push({ p: p.clone(), cap: Math.atan2(piste.tx[i], piste.tz[i]), g: [prof, h, l, graine], cote, rue: !rangee });
    }
  }
  // Montmartre : la ville en contrebas du belvédère, vue par les toits
  if (!quai && !tour) for (let k = 0; k < 150 && places.length < 260; k++) {
    p.set(385 + r() * 190, 0, -190 + r() * 430);
    if (places.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < 19)) continue;
    places.push({ p: p.clone(), cap: r() < .7 ? 0 : 1.2, g: [13, 13 + Math.floor(r() * 4) * 3.15, 18 + r() * 8, r() * 90], cote: 1, rue: false });
  }
  // Rives et quartiers autour de la tour : la ville ferme l'horizon sans couper la vue
  if (tour) for (let k = 0; k < 900 && places.length < 330; k++) {
    const gauche = r() < .4, sud = r() < .62;
    p.set(gauche ? 205 + r() * 230 : -120 - r() * 300, 0, sud ? 246 + r() * 620 : -190 + r() * 250);
    const rep = piste.reperer(p.x, p.z);
    if (reserve(10) || Math.hypot(p.x - piste.x[rep.indice], p.z - piste.z[rep.indice]) < recul + 32 || places.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < 23)) continue;
    places.push({ p: p.clone(), cap: r() < .6 ? Math.PI / 2 : 0, g: [15, 19 + Math.floor(r() * 4) * 3.15, 22 + r() * 6, r() * 90], cote: 1, rue: false });
  }
  // Rive d'en face
  if (quai) for (let z = -330; z < 330; z += 20) {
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

  private readonly carte: { texture: Texture; zone: Vector4 };
  private readonly hauteurs: DataTexture | null = null;
  /** Ce qui bouge dans le décor. */
  animer = (_dt: number, _reel: number, _echos: number) => {};
  /** Un écho naît ; la course se termine (ou recommence). */
  naitre = (_couleur: number) => {};
  arrivee = (_oui: boolean) => {};

  /** Fait de ce décor celui que lisent tous les shaders. */
  activer() {
    const { relief, definition } = this.piste, C = COMMUN;
    C.carteLumiere.value = this.carte.texture;
    C.carteZone.value.copy(this.carte.zone);
    C.relief.value = relief ? 1 : 0;
    C.carteHauteur.value = this.hauteurs;
    if (relief) C.zoneHauteur.value.set(relief.x0, relief.z0, relief.maille, Relief.N);
    C.quai.value = definition.quai ? 1 : 0;
    FOND.sansTour.value = definition.tour ? 1 : 0;
    SOL.hauteur = (x, z) => this.piste.hauteur(x, z);
  }

  constructor(readonly piste: Piste, anisotropie: number) {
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
    const terre = () => materiau({
      depthWrite: false,
      vertexShader: 'varying vec3 vM; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projeterSol(m); }',
      fragmentShader: 'varying vec3 vM; varying float vD; void main() { gl_FragColor = vec4(brumer(vec3(.007, .008, .015) + lumiere(vM.xz) * .02, vD), 1.); }',
    });
    // Butte : herbe sous la lune et les réverbères, murs de soutènement là où la pente est trop raide.
    const butte = (percee: boolean) => materiau({
      vertexShader: `varying vec3 vM, vN; varying float vD; void main() {
        vec4 w = modelMatrix * vec4(position, 1.); float e = 1.2, h = hauteur(w.xz);
        vN = vec3(hauteur(w.xz - vec2(e, 0.)) - hauteur(w.xz + vec2(e, 0.)), 2. * e, hauteur(w.xz - vec2(0., e)) - hauteur(w.xz + vec2(0., e)));
        w = monter(w); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projeterSol(m); }`,
      fragmentShader: `varying vec3 vM, vN; varying float vD;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
        float b2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
        void main() {
          ${percee ? `if (vM.z > ${PARVIS.rive0.toFixed(1)} && vM.z < ${PARVIS.rive1.toFixed(1)}) discard;` : ''}
          vec3 n = normalize(vN), L = lumiere(vM.xz);
          float touffe = b2(vM.xz * 1.7) * .5 + b2(vM.xz * .31) * .5, net = exp(-vD * .02);
          vec3 herbe = mix(vec3(.10, .15, .07), vec3(.26, .30, .12), touffe) * (1. - .35 * net * h2(floor(vM.xz * 9.)));
          // Appareil de pierre : assises horizontales, joints décalés, lierre par endroits
          float u = abs(n.x) > abs(n.z) ? vM.z : vM.x, a = floor(vM.y / .55); vec2 q = vec2(u / 1.1 + .5 * mod(a, 2.), vM.y / .55), f = fract(q);
          float joint = smoothstep(.0, .06, min(f.x, 1. - f.x)) * smoothstep(.0, .12, min(f.y, 1. - f.y));
          vec3 pierre = vec3(.30, .27, .25) * (.65 + .5 * h2(floor(q))) * mix(1., .45 + .55 * joint, net);
          pierre = mix(pierre, vec3(.07, .13, .06), smoothstep(.55, .68, b2(vec2(u * .28, vM.y * .5))));
          float mur = smoothstep(.86, .78, n.y);
          vec3 c = mix(herbe, pierre, mur);
          float lune = max(dot(n, normalize(vec3(-.62, .55, .71))), 0.);
          c *= vec3(.075, .085, .15) + vec3(.10, .13, .24) * lune + L * (.42 + .3 * mur);
          gl_FragColor = vec4(brumer(c, vD), 1.);
        }`,
    });
    // Au-delà : la ville endormie, semée de lumières jusqu'à l'horizon.
    const plaine = () => materiau({
      depthWrite: false, // tout au fond : seuls les pixels encore vides sont calculés
      vertexShader: 'varying vec3 vM; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; gl_Position.z = gl_Position.w * .99997; }',
      fragmentShader: `varying vec3 vM; varying float vD;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }
        float feux(vec2 p, float r, float seuil) { vec2 i = floor(p), c = vec2(h2(i), h2(i + 7.)) * .6 + .2; return step(seuil, h2(i + 3.)) * smoothstep(r, r * .3, length(fract(p) - c)); }
        void main() {
          float d = distance(vM.xz, oeil.xz), loin = smoothstep(250., 1700., d);
          vec2 e = fwidth(vM.xz / 26.); float net = 1. - smoothstep(.25, .8, max(e.x, e.y));
          float f = feux(vM.xz / 26., .10 + e.x + e.y * .5, .45) + .5 * feux(vM.xz / 11. + 4., .10, .72) * (1. - loin);
          vec3 c = vec3(.012, .012, .026) + mix(ambre, vec3(1., .8, .62), h2(floor(vM.xz / 26.))) * (f * net * .75 + .055 * (1. - net));
          gl_FragColor = vec4(mix(c, brume * .9 + vec3(.108, .045, .029), loin * loin * .96), 1.);
        }`,
    });
    const { relief, definition: { quai, sol, rapide, tour } } = piste;
    // En relief, le sol écrit sa profondeur : dessiné après les objets, il ne calcule que ce qu'on voit.
    if (relief) {
      const L = relief.maille * (Relief.N - 1);
      ajouter(new PlaneGeometry(L, L, 150, 150).rotateX(-Math.PI / 2).translate(relief.x0 + L / 2, -.35, relief.z0 + L / 2), butte(!!tour), .15);
      ajouter(new PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2).translate(relief.x0 + L / 2, relief.min - 1.5, relief.z0 + L / 2), plaine(), .2);
    } else {
      ajouter(new PlaneGeometry(1200, 2000).rotateX(-Math.PI / 2).translate(SEINE.rive + 600, -.02, 0), terre(), -12);
      ajouter(new PlaneGeometry(900, 2000).rotateX(-Math.PI / 2).translate(SEINE.autreRive - 450, 0, 0), terre(), -12);
    }
    const bande: [number, number][] = relief ? [-1, -.66, -.33, 0, .33, .66, 1].map((k) => [k * w, 0]) : [[-w, 0], [w, 0]];
    ajouter(balayer(piste, bande), materiauRoute(w, anisotropie, !!relief, sol === 'paves', rapide ? tunnelsGLSL(piste) : null, !!tour), relief ? .1 : -10);
    if (!rapide) for (const s of [1, -1]) ajouter(balayer(piste, ([[w, 0], [w, .78], [w + .06, .84], [w + .40, .84], [w + .46, .78], [w + .46, .16], [w + 9, .16], ...(relief ? [[w + 9, -2.5]] : [])] as [number, number][])
      .map(([e, y]) => [e * s, y] as const)), materiauTrottoir(s));

    if (!rapide) this.poserLampadaires(piste, points, sources);
    this.poserChevrons(piste);

    // Immeubles, puis leurs boutiques côté rue
    const immeubles = placerImmeubles(piste), r = hasard(9), boutiques: Boutique[] = [], toits: { p: Vector3; cap: number }[] = [];
    let precedent = -1;
    for (const b of immeubles) {
      const sin = Math.sin(b.cap), cos = Math.cos(b.cap);
      const local = (x: number, y: number, z: number) => new Vector3(b.p.x + x * cos + z * sin, y, b.p.z - x * sin + z * cos);
      for (const z of [-.28, .3]) if (r() < .8) {
        const t = local(0, b.g[1] - .3, z * b.g[2]);
        t.y += piste.hauteur(b.p.x, b.p.z) - piste.hauteur(t.x, t.z);
        toits.push({ p: t, cap: b.cap + Math.PI / 2 });
      }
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
    this.semis.push(blocs, ...rez.semis, ...(rapide ? [] : creerMobilier(piste, boutiques, toits, sources)));
    const particulier = quai ? null : rapide ? creerPeripherique(piste, anisotropie, points, sources, this.lampes, immeubles) : tour ? creerTour(piste, anisotropie, points, sources, this.lampes) : creerMontmartre(piste, points, sources);
    if (particulier) this.semis.push(...particulier.semis);
    for (const x of this.semis) g.add(x.groupe);
    g.add(rez.groupe);
    if (quai) g.add(creerSeine(anisotropie, points, sources));
    else { g.add(particulier!.groupe); this.animer = particulier!.animer; if ('naitre' in particulier!) { this.naitre = particulier.naitre; this.arrivee = particulier.arrivee; } }
    g.add(halos(points, 5.2, .5, false), halos(points.filter((p) => p.reflet), 3.4, .5, true));
    this.carte = calculerCarte(piste, sources);
    if (relief) {
      this.hauteurs = new DataTexture(relief.h, Relief.N, Relief.N, RedFormat, FloatType);
      this.hauteurs.needsUpdate = true;
    }

    // Ligne de départ
    const damier = materiau({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 q; varying vec3 vL; void main() { q = uv; vec4 w = modelMatrix * vec4(position, 1.); vL = lumiere(w.xz); gl_Position = projectionMatrix * viewMatrix * monter(w); }',
      fragmentShader: 'varying vec2 q; varying vec3 vL; void main() { vec2 c = floor(q * vec2(34., 4.)); gl_FragColor = vec4(vec3(.055, .062, .085) + vL * .11, mod(c.x + c.y, 2.) * .8); }',
    });
    const ligne = ajouter(new PlaneGeometry(piste.definition.largeur - 1.6, 2, 6, 2).rotateX(-Math.PI / 2), damier, 0);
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
      const ancien = !piste.definition.quai;
      if (!ancien && p.x < 30 && Math.abs(p.z - SEINE.pont) < SEINE.pontDemi + 3) continue;
      places.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap + (cote < 0 ? Math.PI : 0)), UN));
      const l = piste.point(d, cote * (piste.demiLargeur + (ancien ? 1.1 : -.95))).setY(ancien ? 4.3 : 7.0).clone();
      this.lampes.push(l);
      points.push({ p: l, c, t: 1, reflet: true });
      sources.push({ x: l.x, z: l.z, couleur: c, force: 1, hauteur: ancien ? 6 : 7 });
    }
    const fer = 0x2a303e;
    const geo = !piste.definition.quai ? lanterne() : mergeGeometries([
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
    const inst = new InstancedMesh(new PlaneGeometry(1.7, 1), materiau({
      side: DoubleSide, uniforms: { c: { value: new Color(CONFIG.palette.ambre) } },
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * viewMatrix * monter(instanceMatrix * vec4(position, 1.)); }',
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
    const lampes = COMMUN.lampes.value, limite = Math.min(l[COMMUN.nbLampes.value]?.d ?? 95, 95);
    lampes.forEach((v, i) => {
      const s = l[i];
      if (s && s.d < 95) v.set(s.p.x, s.p.y, s.p.z, Math.min(1, Math.max(0, (limite - s.d) / 14)));
      else v.w = 0;
    });
  }
}
