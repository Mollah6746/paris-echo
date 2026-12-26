import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight,
  Quaternion, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { carteFlaques, normaleBitume } from '../rendu/textures';
import type { Piste } from './piste';

const Y = new Vector3(0, 1, 0);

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
  g.computeVertexNormals();
  return g;
}

function materiauRoute(demi: number, anisotropie: number) {
  const m = new MeshStandardMaterial({ color: 0x10131b, roughness: 0.4, metalness: 0, envMapIntensity: 0.26, side: DoubleSide });
  const uniforms = { grain: { value: normaleBitume(anisotropie) }, flaques: { value: carteFlaques(anisotropie) } };
  m.depthWrite = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSol; varying vec3 vMonde;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = uv; vMonde = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSol; varying vec3 vMonde; uniform sampler2D grain, flaques;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float nappe = texture2D(flaques, vMonde.xz * .021).r * .65 + texture2D(flaques, vMonde.zx * .067).r * .35;
        float eau = smoothstep(.46, .64, nappe);
        float e = vSol.x - ${demi.toFixed(2)};
        float fe = fwidth(e) + .004;
        // Usure du marquage
        float use = .55 + .45 * smoothstep(.35, .6, texture2D(flaques, vMonde.xz * .31).r);
        float axe = (1. - smoothstep(.07, .07 + fe, abs(e))) * step(fract(vSol.y / 12.), .34);
        float rive = 1. - smoothstep(.08, .08 + fe, abs(abs(e) - ${(demi - 0.75).toFixed(2)}));
        diffuseColor.rgb *= mix(.8 + .5 * nappe, .45, eau);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .44, .50), max(axe, rive) * use);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.36, .13, eau);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec2 g1 = texture2D(grain, vMonde.xz * 1.3).rg - .5, g2 = texture2D(grain, vMonde.zx * .37).rg - .5;
        vec2 rel = (g1 + g2 * .5) * mix(.34, .03, eau);
        normal = normalize((viewMatrix * vec4(rel.x, 1., rel.y, 0.)).xyz);`);
  };
  return m;
}

/** Points lumineux toujours face caméra. Sous le sol, étirés, ils simulent le reflet mouillé. */
function halos(positions: Vector3[], couleurs: Color[], taille: number, force: number, reflet: boolean) {
  const g = new PlaneGeometry(1, 1);
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { taille: { value: taille }, force: { value: force }, brume: { value: CONFIG.ambiance.densiteBrume } },
    vertexShader: /* glsl */ `
      varying vec2 q; varying vec3 c; varying float a; uniform float taille, brume;
      void main() {
        q = position.xy * 2.; c = instanceColor;
        vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.);
        float dist = -p.z;
        a = exp(-dist * brume * .8) * smoothstep(1., 9., dist);
        ${reflet ? 'p.xy += position.xy * vec2(taille * .42, taille * 3.2);' : 'p.xy += position.xy * taille * (1. + dist * .006);'}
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
  const i = new InstancedMesh(g, m, positions.length);
  const mat = new Matrix4();
  positions.forEach((p, k) => {
    i.setMatrixAt(k, mat.makeTranslation(p.x, reflet ? -p.y : p.y, p.z));
    i.setColorAt(k, couleurs[k]);
  });
  i.frustumCulled = false;
  i.renderOrder = reflet ? 1 : 6;
  return i;
}

/** Façades haussmanniennes dessinées par le shader : travées, balcons, corniche, combles en zinc. */
function materiauFacade() {
  return new ShaderMaterial({
    uniforms: { brume: { value: new Color(CONFIG.palette.brume) }, densite: { value: CONFIG.ambiance.densiteBrume }, ambre: { value: new Color(CONFIG.palette.ambre) } },
    vertexShader: /* glsl */ `
      attribute vec4 gabarit;
      varying vec3 vP, vN, vNm; varying vec4 vG; varying float dist;
      void main() {
        vG = gabarit; vN = normal; vP = position * gabarit.xyz;
        vec4 w = instanceMatrix * vec4(position, 1.);
        vNm = normalize(mat3(instanceMatrix) * (normal / gabarit.xyz));
        vec4 m = viewMatrix * w; dist = -m.z;
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vN, vNm; varying vec4 vG; varying float dist;
      uniform vec3 brume, ambre; uniform float densite;
      float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        float haut = vG.y, y = vP.y + haut * .5;
        float x = abs(vN.x) > .5 ? vP.z + vG.z * .5 : vP.x + vG.x * .5;
        float flanc = abs(vN.x) > .5 ? 1. : 0.;
        vec3 pierre = mix(vec3(.052, .054, .076), vec3(.070, .062, .070), h(vec3(vG.w)));
        pierre *= .75 + .35 * abs(vNm.x);
        // Lumière des lampadaires qui remonte sur la pierre
        vec3 c = pierre + ambre * .105 * exp(-y * .20) + ambre * .012;
        if (vN.y > .5) c = vec3(.012, .016, .030);
        else {
          float rdc = 4.6, etage = 3.15, travee = 2.5;
          float comble = haut - 4.2;
          float n = floor((y - rdc) / etage), fy = fract((y - rdc) / etage) * etage;
          float t = floor(x / travee), fx = abs(fract(x / travee) - .5) * travee;
          vec3 cle = vec3(t, n, vG.w + flanc * 9.);
          float net = clamp(1.6 - dist * .006, 0., 1.);
          if (y < rdc) {
            // Rideaux de fer et vitrines
            float b = floor(x / 5.), bx = abs(fract(x / 5.) - .5) * 5.;
            float petit = min(abs(fract(bx / 1.03) - .5) * 1.03, abs(y - 2.75));
            float vit = step(bx, 2.05) * step(.5, y) * step(y, 3.5);
            float r = h(vec3(b, 3., vG.w + flanc));
            vec3 l = r > .86 ? vec3(.10, .72, .85) : r > .74 ? vec3(.85, .12, .48) : r > .5 ? ambre : vec3(.012, .014, .02);
            c = mix(c * .7, l * (.10 + .42 * smoothstep(.4, 3.4, y)) * (.35 + .65 * step(.045, petit)) * (.55 + .45 * h(vec3(floor(bx / 1.03 + .5), b, vG.w))), vit);
            c += l * step(.5, r) * .9 * step(abs(y - 3.95), .12) * step(bx, 1.7);
          } else if (y > comble) {
            c = vec3(.026, .034, .056) * (.8 + .3 * step(.5, fract(x * 1.6)));
            float lucarne = step(fx, .55) * step(.7, y - comble) * step(y - comble, 2.5);
            c = mix(c, h(cle) > .7 ? ambre * .75 : vec3(.012, .016, .03), lucarne);
          } else {
            float fen = step(fx, .60) * step(.35, fy) * step(fy, 2.55);
            float cadre = step(fx, .78) * step(.25, fy) * step(fy, 2.75);
            float r = h(cle);
            vec3 l = r > .78 ? mix(ambre, vec3(1., .78, .5), h(cle + 4.)) * (.35 + .85 * h(cle + 7.)) : vec3(.010, .014, .028);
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
        }
        c = mix(brume, c, exp(-dist * dist * densite * densite * .7));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
}

function creerImmeubles(piste: Piste) {
  const r = hasard(77), p = new Vector3();
  const recul = piste.demiLargeur + 9;
  const places: { p: Vector3; cap: number; g: [number, number, number, number] }[] = [];
  // Deux rangées : la rue, puis des volumes plus hauts et lointains pour la silhouette.
  for (const [rangee, pas] of [[0, 17], [1, 30]] as const) for (const cote of [1, -1]) {
    for (let d = 0; d < piste.longueur; d += pas) {
      const prof = 13 + r() * 3;
      const l = pas + 1.5 + rangee * 12, h = (rangee ? 25 + r() * 15 : 19 + Math.floor(r() * 3) * 3.15);
      const e = cote * (recul + prof / 2 + rangee * 48 + r() * 0.8);
      piste.point(d, e, p);
      const rep = piste.reperer(p.x, p.z);
      if (Math.abs(rep.ecart) < recul + prof / 2 - 1 && Math.hypot(p.x - piste.x[rep.indice], p.z - piste.z[rep.indice]) < recul + prof / 2 - 1) continue;
      if (Math.hypot(p.x - piste.x[rep.indice], p.z - piste.z[rep.indice]) < recul + l * 0.42) continue;
      if (places.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < (rangee ? 24 : 11))) continue;
      const i = Math.floor(d / piste.pas) % piste.n;
      places.push({ p: p.clone(), cap: Math.atan2(piste.tx[i], piste.tz[i]), g: [prof, h, l, r() * 90] });
    }
  }
  const geo = new BoxGeometry(1, 1, 1);
  geo.setAttribute('gabarit', new InstancedBufferAttribute(new Float32Array(places.flatMap((q) => q.g)), 4));
  const m = new InstancedMesh(geo, materiauFacade(), places.length);
  const mat = new Matrix4(), quat = new Quaternion();
  places.forEach((q, i) => m.setMatrixAt(i, mat.compose(
    q.p.setY(q.g[1] / 2), quat.setFromAxisAngle(Y, q.cap), new Vector3(q.g[0], q.g[1], q.g[2]))));
  m.frustumCulled = false;
  return m;
}

export class Decor {
  readonly groupe = new Group();
  private readonly lampes: Vector3[] = [];
  private readonly lumieres: PointLight[] = [];
  private readonly proches: { p: Vector3; d: number }[] = [];

  constructor(piste: Piste, anisotropie: number) {
    const P = CONFIG.palette, A = CONFIG.ambiance, g = this.groupe, w = piste.demiLargeur;
    const ajouter = (geo: BufferGeometry, mat: ConstructorParameters<typeof Mesh>[1], ordre = 0) => {
      const m = new Mesh(geo, mat);
      m.renderOrder = ordre;
      m.frustumCulled = false;
      g.add(m);
      return m;
    };

    // Le sol n'écrit pas de profondeur : les reflets placés « sous » lui restent visibles.
    const terrain = new MeshStandardMaterial({ color: 0x080a12, roughness: 0.75, envMapIntensity: 0.3, depthWrite: false });
    const sol = ajouter(new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), terrain, -12);
    sol.position.set(180, -0.02, 0);
    ajouter(balayer(piste, [[-w, 0], [w, 0]]), materiauRoute(w, anisotropie), -10);

    // Trottoirs, bordures et parapets avec un fil lumineux : cyan à gauche, magenta à droite
    const pierre = new MeshStandardMaterial({ color: 0x2a2d38, roughness: 0.62, envMapIntensity: 0.5, side: DoubleSide });
    for (const s of [1, -1]) {
      ajouter(balayer(piste, ([[w, 0], [w, .78], [w + .06, .84], [w + .40, .84], [w + .46, .78], [w + .46, .16], [w + 9, .16]] as const)
        .map(([e, y]) => [e * s, y] as const)), pierre);
      const fil = new MeshBasicMaterial({ color: new Color(s > 0 ? P.cyan : P.magenta).multiplyScalar(1.7), side: DoubleSide });
      ajouter(balayer(piste, [[(w - .012) * s, .60], [(w - .012) * s, .65]]), fil);
      const lueur = new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
        uniforms: { c: { value: new Color(s > 0 ? P.cyan : P.magenta) }, k: { value: A.densiteBrume } },
        vertexShader: 'varying vec2 q; varying float d; void main() { q = uv; vec4 m = modelViewMatrix * vec4(position, 1.); d = -m.z; gl_Position = projectionMatrix * m; }',
        fragmentShader: 'varying vec2 q; varying float d; uniform vec3 c; uniform float k; void main() { float t = clamp(q.x / 3., 0., 1.); gl_FragColor = vec4(c * .17 * pow(1. - t, 2.6) * exp(-d * k), 1.); }',
      });
      ajouter(balayer(piste, [[w * s, .012], [(w - 3) * s, .012]]), lueur, 1);
    }

    this.poserLampadaires(piste);
    this.poserChevrons(piste);
    g.add(creerImmeubles(piste));

    // Ligne de départ
    const damier = new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 q; void main() { vec2 c = floor(q * vec2(34., 4.)); gl_FragColor = vec4(vec3(.30, .32, .36), mod(c.x + c.y, 2.) * .75); }',
    });
    const ligne = ajouter(new PlaneGeometry(piste.definition.largeur - 1.6, 2).rotateX(-Math.PI / 2), damier, 1);
    ligne.position.copy(piste.point(0, 0)).setY(.012);
    ligne.rotation.y = Math.atan2(piste.tx[0], piste.tz[0]);
  }

  private poserLampadaires(piste: Piste) {
    const n = Math.round(piste.longueur / CONFIG.ambiance.espacementLampadaires / 2) * 2;
    const mat = new Matrix4(), q = new Quaternion(), un = new Vector3(1, 1, 1), p = new Vector3();
    const mats = mergeGeometries([
      new CylinderGeometry(.05, .09, 6.6, 10).translate(0, 3.3, 0),
      new CylinderGeometry(.15, .19, .9, 10).translate(0, .45, 0),
      new CylinderGeometry(.03, .04, 2.0, 8).rotateZ(Math.PI / 2 - .28).translate(-.93, 6.85, 0),
      new BoxGeometry(.9, .07, .26).translate(-2.05, 7.12, 0),
    ])!;
    const poteaux = new InstancedMesh(mats, new MeshStandardMaterial({ color: 0x14171f, metalness: .7, roughness: .4 }), n);
    const tetes = new InstancedMesh(new BoxGeometry(.8, .03, .2).translate(-2.05, 7.08, 0),
      new MeshBasicMaterial({ color: new Color(CONFIG.palette.ambre).multiplyScalar(7) }), n);
    for (let i = 0; i < n; i++) {
      const d = (i / n) * piste.longueur, cote = i % 2 ? 1 : -1;
      const k = Math.floor(d / piste.pas) % piste.n, cap = Math.atan2(piste.tx[k], piste.tz[k]);
      piste.point(d, cote * (piste.demiLargeur + 1.1), p);
      mat.compose(p, q.setFromAxisAngle(Y, cap + (cote < 0 ? Math.PI : 0)), un);
      poteaux.setMatrixAt(i, mat);
      tetes.setMatrixAt(i, mat);
      this.lampes.push(piste.point(d, cote * (piste.demiLargeur - .95)).setY(7.0).clone());
    }
    poteaux.frustumCulled = tetes.frustumCulled = false;
    const c = this.lampes.map(() => new Color(CONFIG.palette.ambre));
    this.groupe.add(poteaux, tetes, halos(this.lampes, c, 5.2, .5, false), halos(this.lampes, c, 3.4, .5, true));
    // Quelques vraies lumières suivent la voiture : ce sont leurs reflets qui glissent sur la peinture.
    for (let i = 0; i < CONFIG.ambiance.lampadairesReels; i++) {
      const l = new PointLight(CONFIG.palette.ambre, 0, 42, 1.7);
      this.lumieres.push(l);
      this.groupe.add(l);
    }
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
      q.setFromAxisAngle(Y, cap + (cote > 0 ? -Math.PI / 2 : Math.PI / 2));
      places.push(new Matrix4().compose(p, q, new Vector3(1, 1, 1)));
    }
    const m = new ShaderMaterial({
      side: DoubleSide, uniforms: { c: { value: new Color(CONFIG.palette.ambre) }, sens: { value: 1 }, temps: { value: 0 } },
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 q; uniform vec3 c;
        void main() {
          vec2 p = (q - .5) * vec2(1.7, 1.);
          float d = abs(p.x + abs(p.y) * .8 - .18);
          float f = fwidth(d);
          float v = (1. - smoothstep(.13 - f, .13 + f, d)) * step(abs(p.y), .38);
          gl_FragColor = vec4(mix(vec3(.010, .012, .020), c * 2.1, v), 1.);
        }`,
    });
    // La face avant regarde la piste ; le miroir en X oriente la flèche selon le côté.
    const inst = new InstancedMesh(new PlaneGeometry(1.7, 1), m, places.length);
    places.forEach((x, i) => {
      const cote = -Math.sign(piste.courbure[piste.reperer(x.elements[12], x.elements[14]).indice]);
      if (cote < 0) x.multiply(new Matrix4().makeScale(-1, 1, 1));
      inst.setMatrixAt(i, x);
    });
    inst.frustumCulled = false;
    this.groupe.add(inst);
  }

  mettreAJour(centre: Vector3) {
    const l = this.proches;
    l.length = 0;
    for (const p of this.lampes) {
      const d = Math.hypot(p.x - centre.x, p.z - centre.z);
      if (d < 95) l.push({ p, d });
    }
    l.sort((a, b) => a.d - b.d);
    // L'intensité s'annule au rang suivant : une lumière change de place sans clignoter.
    const limite = l[this.lumieres.length]?.d ?? 95;
    this.lumieres.forEach((lum, i) => {
      const s = l[i];
      lum.intensity = s ? 175 * Math.min(1, Math.max(0, (limite - s.d) / 14)) : 0;
      if (s) lum.position.copy(s.p);
    });
  }
}
