import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group,
  InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearMipmapLinearFilter, Matrix4, Mesh, Path, PlaneGeometry, Quaternion, RepeatWrapping, Shape, TubeGeometry, Vector3, Vector4, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { CONFORT } from '../coeur/confort';
import { telephone } from '../coeur/appareil';
import { amortir, borner, hasard } from '../coeur/maths';
import { feuillage, normaleBitume } from '../rendu/textures';
import { COMMUN, materiau, materiauObjet, type Source } from './commun';
import type { Points } from './decor';
import { colorer } from './geometrie';
import { arbre } from './mobilier';
import { lanterne } from './montmartre';
import { ailes } from './palais';
import { PARVIS, type Piste } from './piste';
import { DETAIL, Semis } from './semis';

const T = CONFIG.tour, Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1), { rive0, rive1, eau: EAU } = PARVIS;
const HAUT = 198, JONCTION = 110;
const CYAN = new Color(CONFIG.palette.cyan), MAGENTA = new Color(CONFIG.palette.magenta), AMBRE = new Color(CONFIG.palette.ambre);

/** Lumière de la tour, partagée par ses fers, la route et le fleuve : tous changent ensemble. */
export const LUEUR = {
  /** Onde d'une naissance : hauteur atteinte, force, demi-épaisseur du front. */
  ondeTour: { value: new Vector4(0, 0, 9, 0) },
  ondeTourC: { value: new Color() },
  /** Présence de chaque écho dans les fers, et part prise sur les couleurs d'origine. */
  poidsEchos: { value: new Vector4() },
  partEchos: { value: 0 },
  couleursEchos: { value: CONFIG.echos.couleurs.map((c) => new Color(c)) },
  axeTour: { value: new Vector3(PARVIS.x, 0, PARVIS.z) },
};

/** Demi-largeur de la tour (extérieur, puis creux entre les pieds) selon la hauteur. */
const PROFIL: readonly (readonly [number, number])[] = [[0, 41], [19, 30.6], [38, 22.8], [57, 16.9], [76, 12.9], [100, 9.4], [130, 6.7], [160, 4.8], [182, 3.7], [HAUT, 3]];
function lisse(pts: readonly (readonly [number, number])[], h: number) {
  let i = 0;
  while (i < pts.length - 2 && h > pts[i + 1][0]) i++;
  const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], d = x1 - x0, t = borner((h - x0) / d, 0, 1);
  const pente = (k: number) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * d * pente(i) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * d * pente(i + 1);
}
export const exterieur = (h: number) => lisse(PROFIL, h);
const interieur = (h: number) => Math.max(0, lisse([[0, 24.8], [19, 17.4], [38, 12.2], [57, 8.4], [76, 5.4], [96, 2.2], [JONCTION, 0]], h));

export const GLSL_TOUR = /* glsl */ `
  uniform vec4 ondeTour, poidsEchos; uniform vec3 ondeTourC, axeTour; uniform float partEchos; uniform vec3 couleursEchos[4];
  /** Cyan aux pieds, violet, magenta au sommet ; les couleurs des échos s'y enroulent. */
  vec3 teinteTour(float y, float a) {
    float k = clamp(y / ${HAUT.toFixed(1)}, 0., 1.);
    vec3 c = mix(mix(cyan * .8, vec3(.24, .22, 1.), smoothstep(.04, .36, k)), magenta, smoothstep(.36, .92, k));
    if (partEchos > .001) {
      float u = y * .0125 + a * .007 - temps * .05;
      vec4 w = pow(vec4(.5) + .5 * cos(6.28318 * (vec4(u) - vec4(0., .25, .5, .75))), vec4(2.4)) * poidsEchos + 1e-4;
      vec3 m = (couleursEchos[0] * w.x + couleursEchos[1] * w.y + couleursEchos[2] * w.z + couleursEchos[3] * w.w) / (w.x + w.y + w.z + w.w);
      c = mix(c, m, partEchos);
    }
    return c;
  }
  /** Front coloré qui monte des pieds au sommet, et la traîne qu'il laisse. */
  vec3 montee(float y) {
    if (ondeTour.y <= 0.) return vec3(0.);
    float d = y - ondeTour.x;
    return ondeTourC * ondeTour.y * (exp(-d * d / (ondeTour.z * ondeTour.z)) * 2.6 + (d < 0. ? .75 * exp(d * .018) : 0.));
  }
  float profilTour(float y) { float k = clamp(y / ${HAUT.toFixed(1)}, 0., 1.); return 3. + 38. * pow(1. - k, 3.1); }
  /** La tour vue dans l'eau : le rayon réfléchi est prolongé jusqu'à son axe. mou : largeur du flou, en radians. */
  vec3 refletTour(vec3 p, vec3 R, float mou) {
    float rh = max(length(R.xz), 1e-4); vec2 dir = R.xz / rh, v = axeTour.xz - p.xz;
    // Sous le premier étage : son plafond de lumière
    vec2 q = p.xz + R.xz * (38. - p.y) / max(R.y, 1e-3) - axeTour.xz; float b = max(abs(q.x), abs(q.y));
    vec3 c = teinteTour(38., q.x) * smoothstep(26., 20., b) * smoothstep(7., 11., b) * (.25 + .75 * smoothstep(.2, 1., cos(b * 1.9))) * step(.02, R.y);
    float t = dot(v, dir); if (t < 8.) return c;
    float h = p.y + R.y / rh * t, l = abs(v.x * dir.y - v.y * dir.x), w = profilTour(h), e = 2.2 + t * mou, m = 9. + t * .03;
    float corps = smoothstep(w + e, w - e, l) * smoothstep(214., 190., h) * smoothstep(-2., 3., h);
    // Le vide entre les pieds, sous l'arche
    // Croisillons, brouillés par la pluie
    corps *= .55 + .45 * smoothstep(.2, 1., max(abs(cos((l + h) * 3.14159 / m)), abs(cos((l - h) * 3.14159 / m))));
    corps *= 1. - .85 * smoothstep(e, -e, l - .56 * w) * smoothstep(36. + e, 26. - e, h);
    float etages = exp(-pow((h - 39.) / (2.2 + e * .5), 2.)) + exp(-pow((h - 77.) / (2. + e * .5), 2.));
    return c + (teinteTour(h, 0.) * (.55 + .9 * etages) + montee(h)) * corps * exp(-t * .0011) * smoothstep(6., 60., t);
  }
`;
const SOMMET_TOUR = 'varying vec3 vM; varying vec2 vQ; varying float vD; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vM = w.xyz; vQ = uv; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }';
/** La tour perce la brume, mais son sommet s'y perd. */
const GLSL_VOILE = /* glsl */ `
  float voileTour(vec3 p) { return smoothstep(128., 212., p.y + 13. * sin(p.x * .045 + temps * .11) + 8. * sin(p.z * .07 - temps * .16 + p.y * .05)); }
  vec3 brumeTour(vec3 c, float d) { return mix(vec3(.022, .028, .062), c, exp(-d * d * 2.1e-6)); }`;

/** Un panneau de treillis : croisillon principal en poutres ajourées, traverses et petit croisillonnage. */
function treillis(anisotropie: number): Texture {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, N, N);
  const trait = (x0: number, y0: number, x1: number, y1: number, l: number, v: string) => { x.strokeStyle = v; x.lineWidth = l; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
  /** Poutre : deux membrures et leur zigzag. */
  const poutre = (x0: number, y0: number, x1: number, y1: number, e: number, v: string) => {
    const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, n = Math.round(l / (e * 1.7));
    for (const s of [1, -1]) trait(x0 - uy * e / 2 * s, y0 + ux * e / 2 * s, x1 - uy * e / 2 * s, y1 + ux * e / 2 * s, 7, v);
    for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, a = l * i / n, b = l * (i + 1) / n; trait(x0 + ux * a - uy * e / 2 * s, y0 + uy * a + ux * e / 2 * s, x0 + ux * b + uy * e / 2 * s, y0 + uy * b - ux * e / 2 * s, 4, v); }
  };
  x.lineCap = 'butt';
  for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { const a = k * N / 4, b = j * N / 4, m = N / 4; trait(a, b, a + m, b + m, 3, '#6a0000'); trait(a + m, b, a, b + m, 3, '#6a0000'); }
  trait(N / 2, 0, N / 2, N, 6, '#a00000');
  poutre(0, 0, N, N, 34, '#ff0000'); poutre(N, 0, 0, N, 34, '#ff0000');
  poutre(0, N - 17, N, N - 17, 30, '#ff0000'); trait(0, N / 2, N, N / 2, 6, '#b00000');
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = anisotropie;
  return t;
}

const materiauFers = (t: Texture) => materiau({
  transparent: true, premultipliedAlpha: true, depthWrite: false, side: DoubleSide,
  uniforms: { ...LUEUR, fers: { value: t } },
  vertexShader: SOMMET_TOUR,
  fragmentShader: GLSL_TOUR + GLSL_VOILE + /* glsl */ `
    varying vec3 vM; varying vec2 vQ; varying float vD; uniform sampler2D fers;
    void main() {
      float f = texture2D(fers, vQ).r, a = min(vQ.x, 1. - vQ.x), l = fwidth(vQ.x);
      float arete = smoothstep(.055 + l, .055, a), fil = smoothstep(.020 + l, .020, a) * min(1., .012 / max(l, 1e-4) + .35);
      // De loin, les fers se fondent dans la texture : on leur rend leur présence
      f = min(1., f * (1. + 1.7 * smoothstep(.008, .045, l)));
      float plein = max(f, arete), y = vM.y;
      if (plein < .02) discard;
      vec3 t = teinteTour(y, vM.x + vM.z);
      // Projecteurs cachés à chaque étage : la lumière s'éteint en montant
      float feu = y < 38. ? exp(-y * .030) * .8 : y < 76. ? exp(-(y - 38.) * .045) : exp(-(y - 76.) * .012);
      float envers = gl_FrontFacing ? 1. : .55;
      vec3 c = t * (.09 + .80 * feu * (.6 + .4 * f)) * envers + t * fil * 1.5 * envers + vec3(.006, .008, .018);
      c += montee(y) * (.35 + .65 * f) * envers;
      float v = 1. - .93 * voileTour(vM);
      gl_FragColor = vec4(brumeTour(c, vD) * plein * v, plein * v);
    }`,
});

/** Poutres pleines, planchers et cabine : l'attribut emis règle leur lumière propre. */
const materiauPlein = () => materiau({
  uniforms: LUEUR,
  vertexShader: 'attribute float emis; varying float vE; varying vec3 vN; ' + SOMMET_TOUR.replace('vQ = uv;', 'vQ = uv; vE = emis; vN = normalize(mat3(instanceMatrix) * normal);'),
  fragmentShader: GLSL_TOUR + GLSL_VOILE + /* glsl */ `
    varying vec3 vM, vN; varying vec2 vQ; varying float vD, vE;
    void main() {
      vec3 t = teinteTour(vM.y, vM.x + vM.z), c = vec3(.010, .012, .024) + t * (.05 + .10 * max(-vN.y, 0.) + vE);
      if (vN.y < -.5 && vE < .5) {
        // Plafond des étages : cadres de lumière emboîtés
        vec2 q = abs(vM.xz - axeTour.xz); float b = max(q.x, q.y), k = abs(fract(b / 3.3) - .5) * 3.3, w = fwidth(b) + .06;
        c += t * (1.6 * smoothstep(w + .08, .08, k) + .16 * exp(-k * 1.6)) + t * .25 * smoothstep(.1, .0, abs(fract(min(q.x, q.y) / 3.3) - .5));
      }
      c += montee(vM.y) * (.35 + min(vE, 1.));
      gl_FragColor = vec4(mix(brumeTour(c, vD), vec3(.030, .032, .062), .9 * voileTour(vM)), 1.);
    }`,
});

type P3 = [number, number, number];
/** Bande tendue entre deux arêtes ; les panneaux de treillis y restent carrés. */
function bande(hauteurs: number[], a: (h: number) => P3, b: (h: number) => P3, partage = 1): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let v = 0, avant: P3 | null = null;
  hauteurs.forEach((h, i) => {
    const p = a(h), q = b(h), l = Math.max(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), 1.2) / partage;
    if (avant) v += Math.hypot(p[0] - avant[0], p[1] - avant[1], p[2] - avant[2]) / l;
    avant = p;
    pos.push(...p, ...q); uv.push(0, v, 1, v);
    if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

/** Un quart de tour : un pied courbe, une face du fût, une arche et sa poutre. Quatre copies tournées font la tour. */
function quart(loin: boolean): BufferGeometry {
  const pas = loin ? 12 : 4, hauteurs = (de: number, a: number, p: number) => { const n = Math.ceil((a - de) / p); return Array.from({ length: n + 1 }, (_, i) => de + (a - de) * i / n); };
  const E = exterieur, I = interieur, pied = hauteurs(2.5, JONCTION, pas), b = [
    bande(pied, (h) => [E(h), h, I(h)], (h) => [E(h), h, E(h)]),
    bande(pied, (h) => [E(h), h, E(h)], (h) => [I(h), h, E(h)]),
    bande(hauteurs(JONCTION, HAUT, pas * 2), (h) => [E(h), h, -E(h)], (h) => [E(h), h, E(h)]),
  ];
  // Les faces tournées vers l'intérieur ne se voient que de près
  if (!loin) b.push(bande(hauteurs(2.5, 80, pas), (h) => [I(h), h, I(h)], (h) => [I(h), h, E(h)]), bande(hauteurs(2.5, 80, pas), (h) => [I(h), h, I(h)], (h) => [E(h), h, I(h)]));
  // Arche : elle prend appui sur les pieds et touche presque l'étage
  const n = loin ? 14 : 40, arc = (r: number, k: number): P3 => { const t = Math.PI * (k / n), h = 5 + (26.5 + r) * Math.sin(t); return [E(h) + .25, h, Math.cos(t) * (21.6 + r)]; };
  b.push(bande(Array.from({ length: n + 1 }, (_, i) => i), (k) => arc(0, k), (k) => arc(2.7, k)));
  b.push(bande([-1, -.5, 0, .5, 1], (k) => [E(34.4) + .1, 34.4, k * E(34.4)], (k) => [E(38) + .1, 38, k * E(38)]));
  b.push(bande([-1, -.5, 0, .5, 1], (k) => [E(73) + .1, 73, k * E(73)], (k) => [E(76) + .1, 76, k * E(76)]));
  return mergeGeometries(b)!;
}

const lumineux = (g: BufferGeometry, e: number) => { const s = g.index ? g.toNonIndexed() : g; s.setAttribute('emis', new BufferAttribute(new Float32Array(s.attributes.position.count).fill(e), 1)); return s; };
/** Planchers évidés, garde-corps, boutiques des étages, cabine et mât. */
function etages(): BufferGeometry {
  const b: BufferGeometry[] = [];
  const plancher = (l: number, trou: number, y: number, h: number) => {
    const s = new Shape(), t = new Path(), carre = (p: Path, k: number) => { p.moveTo(-k, -k); p.lineTo(k, -k); p.lineTo(k, k); p.lineTo(-k, k); p.closePath(); };
    carre(s, l); if (trou) { carre(t, trou); s.holes.push(t); }
    b.push(lumineux(new ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), 0));
    for (let k = 0; k < 4; k++) for (const [dy, e, ep] of [[.12, 2.4, .22], [h + 1.3, 1.5, .10], [h + .7, .35, .06]]) b.push(lumineux(new BoxGeometry(l * 2 + .3, ep, .16).translate(0, y + dy, l + .1).rotateY(k * Math.PI / 2), e));
  };
  plancher(25.6, 9, 38, 2.2); plancher(15, 4, 76, 1.8); plancher(6, 0, 182, 1.6);
  for (let k = 0; k < 4; k++) {
    b.push(lumineux(new BoxGeometry(15, 4, 5).translate(0, 42.2, 15.5).rotateY(k * Math.PI / 2), .05), lumineux(new BoxGeometry(14, 1.6, .1).translate(0, 42.4, 18.06).rotateY(k * Math.PI / 2), .8));
    b.push(lumineux(new BoxGeometry(6, 3, 3).translate(0, 79.3, 9).rotateY(k * Math.PI / 2), .05), lumineux(new BoxGeometry(5.4, 1, .1).translate(0, 79.6, 10.56).rotateY(k * Math.PI / 2), .8));
  }
  // Arches soulignées d'un double trait
  for (const [ecart, e] of [[0, 1.9], [2.7, .9]]) {
    const pts = Array.from({ length: 41 }, (_, i) => { const t = Math.PI * i / 40, h = 5 + (26.5 + ecart) * Math.sin(t); return new Vector3(exterieur(h) + .4, h, Math.cos(t) * (21.6 + ecart)); });
    for (let k = 0; k < 4; k++) b.push(lumineux(new TubeGeometry(new CatmullRomCurve3(pts), 60, .16, 5).rotateY(k * Math.PI / 2), e));
  }
  b.push(lumineux(new BoxGeometry(7, 5, 7).translate(0, 186, 0), .25), lumineux(new CylinderGeometry(1.2, 3.6, 5, 12).translate(0, 193, 0), .4), lumineux(new CylinderGeometry(.18, .7, 24, 8).translate(0, 206, 0), .8));
  return mergeGeometries(b.map((g) => { const x = g.clone(); if (!x.attributes.uv) x.setAttribute('uv', new Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2)); return x; }))!;
}

/** Poutres en volume, dessinées seulement de près : elles donnent leur épaisseur aux fers de la texture. */
function poutres(): Matrix4[] {
  const l: Matrix4[] = [], q = new Quaternion(), d = new Vector3(), m = new Vector3(), e = new Vector3();
  const tendre = (a: P3, b: P3, ep: number) => {
    for (let k = 0; k < 4; k++) {
      const t = k * Math.PI / 2, c = Math.cos(t), s = Math.sin(t), A = new Vector3(a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c), B = new Vector3(b[0] * c + b[2] * s, b[1], -b[0] * s + b[2] * c);
      d.subVectors(B, A); const long = d.length();
      l.push(new Matrix4().compose(m.addVectors(A, B).multiplyScalar(.5), q.setFromUnitVectors(Y, d.normalize()), e.set(ep, long, ep)));
    }
  };
  const E = exterieur, I = interieur;
  for (let h = 2.5; h < JONCTION - 1; h += 6) {
    const g = Math.min(h + 6, JONCTION);
    for (const [u, v] of [[E, E], [E, I], [I, E], [I, I]] as const) if (h < 80 || u === E && v === E) tendre([u(h), h, v(h)], [u(g), g, v(g)], .62);
  }
  // Croisillons, au rythme des panneaux de la texture
  for (let h = 2.5; h < 100;) {
    const c = E(h) - I(h), g = Math.min(h + c * .98, JONCTION);
    for (const [a, b] of [[(y: number): P3 => [E(y), y, I(y)], (y: number): P3 => [E(y), y, E(y)]], [(y: number): P3 => [E(y), y, E(y)], (y: number): P3 => [I(y), y, E(y)]]]) { tendre(a(h), b(g), .34); tendre(b(h), a(g), .34); tendre(a(h), b(h), .42); }
    h = g;
  }
  return l;
}

/** Nappe de lumière dans la brume, derrière les fers : la silhouette se détache de loin. */
function aura() {
  const m = new Mesh(new PlaneGeometry(1, 1).translate(0, .5, 0), materiau({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: LUEUR,
    vertexShader: 'varying vec2 q; varying float vD; uniform vec3 axeTour; void main() { q = vec2(position.x * 2., position.y); vec3 d = normalize(vec3(axeTour.x - cameraPosition.x, 0., axeTour.z - cameraPosition.z)); vec3 p = axeTour + vec3(-d.z, 0., d.x) * position.x * 230. + vec3(0., position.y * 270., 0.) + d * 45.; vec4 m = viewMatrix * vec4(p, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: GLSL_TOUR + `varying vec2 q; varying float vD; void main() {
      float y = q.y * 270., w = profilTour(y), x = abs(q.x) * 115., g = exp(-max(x - w * .6, 0.) * .035) * smoothstep(1., .55, abs(q.x)) * smoothstep(1., .62, q.y);
      // Au sommet, la lumière s'étale dans le nuage
      g = g * .5 + .9 * exp(-pow((y - 196.) / 34., 2.) - pow(x / 42., 2.));
      gl_FragColor = vec4((teinteTour(y, 0.) * .11 + montee(y) * .10) * g * smoothstep(30., 140., vD), 1.); }`,
  }));
  m.frustumCulled = false; m.renderOrder = .43;
  return m;
}

/** Bouquets discrets derrière la tour, calculés par la carte graphique. */
class Artifice {
  readonly maillage: Mesh;
  private readonly t = { value: -1 };
  private readonly force = { value: 1 };
  constructor() {
    const B = T.artifice.bouquets, E = 84, n = B * E, r = hasard(515), g = new InstancedBufferGeometry(), plan = new PlaneGeometry(1, 1);
    const centre = new Float32Array(n * 4), dir = new Float32Array(n * 4), teinte = new Float32Array(n * 3), c = new Color();
    for (let b = 0; b < B; b++) {
      const x = (b % 2 ? 1 : -1) * (34 + r() * 78), y = 98 + r() * 84, z = PARVIS.z + 95 + r() * 60, depart = (b < 4 ? b * .38 : (b - 2) * T.artifice.intervalle) + r() * .3, rayon = 26 + r() * 17;
      c.setHex(CONFIG.echos.couleurs[b % 4]);
      for (let i = 0; i < E; i++) {
        const k = b * E + i, h = 1 - 2 * (i + .5) / E, a = i * 2.39996, s = Math.sqrt(1 - h * h), v = rayon * (.86 + r() * .2);
        centre.set([x, y, z, depart], k * 4); dir.set([Math.cos(a) * s * v, h * v, Math.sin(a) * s * v, r()], k * 4); c.toArray(teinte, k * 3);
      }
    }
    g.index = plan.index; g.setAttribute('position', plan.attributes.position); g.instanceCount = n;
    g.setAttribute('centre', new InstancedBufferAttribute(centre, 4)); g.setAttribute('dir', new InstancedBufferAttribute(dir, 4)); g.setAttribute('teinte', new InstancedBufferAttribute(teinte, 3));
    this.maillage = new Mesh(g, materiau({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { t: this.t, force: this.force },
      vertexShader: /* glsl */ `attribute vec4 centre, dir; attribute vec3 teinte; uniform float t; varying vec2 q; varying vec3 c;
        vec3 place(float a) { return centre.xyz + dir.xyz * (1. - exp(-1.9 * a)) - vec3(0., 3.2 * a * a, 0.); }
        void main() {
          float a = t - centre.w, vie = 2.3 + dir.w * .7, k = clamp(a / vie, 0., 1.);
          q = position.xy * 2.; c = mix(teinte, vec3(1.), .55 * exp(-a * 4.)) * smoothstep(0., .10, a) * pow(1. - k, 1.4);
          vec4 u = viewMatrix * vec4(place(max(a, 0.)), 1.), v = viewMatrix * vec4(place(max(a - .13, 0.)), 1.);
          vec2 d = u.xy - v.xy; float l = length(d); d = l > .01 ? d / l : vec2(0., 1.);
          vec4 m = mix(v, u, position.x + .5); m.xy += (d * position.x + vec2(-d.y, d.x) * position.y) * (.0032 * -m.z) * step(0., a) * step(k, .999);
          gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: 'varying vec2 q; varying vec3 c; uniform float force; void main() { gl_FragColor = vec4(c * force * (1. - q.y * q.y) * smoothstep(-1.2, .8, q.x), 1.); }',
    }));
    this.maillage.frustumCulled = false; this.maillage.renderOrder = .42; this.maillage.visible = false;
  }
  tirer() { this.t.value = 0; this.force.value = CONFORT.calme ? .45 : 2.4; }
  eteindre() { this.t.value = -1; }
  animer(dt: number) {
    if (this.t.value < 0) { this.maillage.visible = false; return; }
    this.t.value += dt * (CONFORT.calme ? .6 : 1);
    if (this.t.value > T.artifice.bouquets * T.artifice.intervalle + 4) this.t.value = -1;
    this.maillage.visible = this.t.value >= 0;
  }
}

/** Le fleuve coule selon x. Reflets calculés : quais, ponts, lune, et la tour en longue traînée. */
function fleuve(anisotropie: number) {
  const [p0, p1] = PARVIS.ponts, m = new Mesh(new PlaneGeometry(2600, rive1 - rive0).rotateX(-Math.PI / 2), materiau({
    uniforms: { ...LUEUR, vagues: { value: normaleBitume(anisotropie) } },
    vertexShader: 'varying vec3 vM; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: GLSL_TOUR + /* glsl */ `
      varying vec3 vM; varying float vD; uniform sampler2D vagues;
      vec3 berge(float x, float y) {
        float f = fract(x / 26.) - .5; vec2 k = vec2(floor(x / 2.6), floor(y / 3.2));
        vec3 c = vec3(.034, .028, .040) * step(y, 26.) + ambre * 5. * exp(-f * f * 900.) * exp(-pow((y - 10.4) / .9, 2.)) + ambre * .10 * exp(-abs(y - 5.) * .4);
        float fen = step(.74, hash(vec3(k, 5.))) * step(.25, fract(x / 2.6)) * step(fract(x / 2.6), .7) * step(10., y) * step(y, 26.);
        return c + mix(ambre, vec3(1., .75, .5), hash(vec3(k, 8.))) * fen * .6;
      }
      void main() {
        vec3 V = normalize(vM - cameraPosition); float t = temps;
        vec2 a = texture2D(vagues, vM.zx * .021 + vec2(t * .010, t * .022)).rg - .502, b = texture2D(vagues, vM.xz * .057 + vec2(-t * .021, t * .013)).rg - .502, g = texture2D(vagues, vM.zx * .006 + vec2(0., t * .006)).rg - .502;
        vec2 r = (a + b * .7 + g * .6) * (.36 / (1. + vD * .013));
        vec3 N = normalize(vec3(r.x, 1., r.y)), R = reflect(V, N); R.y = abs(R.y);
        vec3 c = mix(vec3(.052, .036, .046), vec3(.014, .020, .052), smoothstep(0., .5, R.y));
        c += vec3(.55, .58, .66) * pow(max(dot(normalize(R), vec3(-.62, .34, .71)), 0.), 260.);
        float bord = R.z < 0. ? ${rive0.toFixed(1)} : ${rive1.toFixed(1)}, d = (bord - vM.z) / (abs(R.z) < 1e-3 ? 1e-3 : R.z), y = R.y * d;
        if (d > 0. && y < 26.) c = berge(vM.x + R.x * d, y);
        if (y > 6. || d < 0.) c += refletTour(vM, R, .012) * 1.5;
        // Ponts : tablier sombre souligné d'un trait de lumière, piles et arches
        for (int i = 0; i < 2; i++) {
          float px = i == 0 ? ${p0.toFixed(1)} : ${p1.toFixed(1)}, dp = (px - sign(R.x) * 21. - vM.x) / (abs(R.x) < 1e-3 ? 1e-3 : R.x), h = R.y * dp;
          float z = vM.z + R.z * dp, k = abs(fract((z - ${rive0.toFixed(1)}) / ${((rive1 - rive0) / 5).toFixed(3)}) - .5) * 2.;
          if (dp > 0. && dp < d && h < 7. && h > 4.6 * sqrt(max(1. - k * k * 1.15, 0.))) c = vec3(.055, .045, .050) + ambre * .12 + cyan * 1.6 * exp(-pow((h - 5.6) * 3., 2.));
        }
        float F = .06 + .94 * pow(1. - max(dot(-V, N), 0.), 4.);
        gl_FragColor = vec4(brumer(vec3(.004, .009, .020) + c * F * 1.15, vD * .8), 1.);
      }`,
  }));
  m.position.set(100, EAU, (rive0 + rive1) / 2); m.frustumCulled = false; m.renderOrder = .05;
  return m;
}

/** Pont de pierre à cinq arches basses, au ras de la chaussée. */
function pont(x: number, demi: number): BufferGeometry[] {
  const f = new Shape(), n = 5, pas = (rive1 - rive0) / n, b: BufferGeometry[] = [];
  f.moveTo(rive0 - 3, EAU - 1); f.lineTo(rive1 + 3, EAU - 1); f.lineTo(rive1 + 3, -.7); f.lineTo(rive0 - 3, -.7); f.closePath();
  for (let i = 0; i < n; i++) { const p = new Path(), c = rive0 + (i + .5) * pas, r = pas / 2 - 1.5; p.moveTo(c - r, EAU - .99); for (let k = 0; k <= 22; k++) { const t = Math.PI * (1 - k / 22); p.lineTo(c + Math.cos(t) * r, EAU + Math.sin(t) * 4.7); } p.lineTo(c + r, EAU - .99); p.closePath(); f.holes.push(p); }
  b.push(colorer(new ExtrudeGeometry(f, { depth: demi * 2, bevelEnabled: false, curveSegments: 1 }).rotateY(-Math.PI / 2).translate(x + demi, 0, 0), 0x8f8780, .035));
  for (const s of [1, -1]) {
    const X = x + s * demi;
    b.push(colorer(new BoxGeometry(.5, .9, rive1 - rive0 + 8).translate(X, .4, (rive0 + rive1) / 2), 0x9a9088, .02), colorer(new BoxGeometry(.12, .12, rive1 - rive0 + 6).translate(X + s * .3, -.35, (rive0 + rive1) / 2), s > 0 ? CONFIG.palette.cyan : CONFIG.palette.magenta, 2));
    for (let i = 0; i <= n; i++) b.push(colorer(new CylinderGeometry(1.2, 1.5, 6.6, 10).translate(X, EAU + 2.6, rive0 + i * pas), 0x8f8780, .04));
    // Pylônes aux quatre coins
    for (const z of [rive0 - 2, rive1 + 2]) b.push(colorer(new BoxGeometry(2.2, 5.4, 2.2).translate(X, 2.6, z), 0xa69c92, .05), colorer(new BoxGeometry(2.7, .5, 2.7).translate(X, 5.5, z), 0xb8aea4, .06), colorer(new CylinderGeometry(.1, .75, 2.4, 4).rotateY(Math.PI / 4).translate(X, 6.9, z), CONFIG.palette.cyan, 1.1));
  }
  return b;
}

/** Une travée du palais : pilier, haute baie éclairée, corniche. */
function travee(): BufferGeometry {
  const b = [colorer(new BoxGeometry(5.1, 1.1, 9).translate(0, .3, 0), 0xa09890, .03), colorer(new BoxGeometry(5.1, 13.4, 6).translate(0, 7, -1.2), 0xa8a098, .035), colorer(new BoxGeometry(5.1, 1.5, 8.6).translate(0, 14.4, 0), 0xc0b8b0, .06)];
  for (const s of [1, -1]) b.push(colorer(new BoxGeometry(1.15, 13.2, 1.5).translate(s * 2, 7, 3), 0xc8c0b8, .10));
  b.push(colorer(new BoxGeometry(2.5, 10.4, .2).translate(0, 6.6, 1.9), 0xffa850, .8), colorer(new BoxGeometry(5.1, .14, .14).translate(0, 13.5, 4.34), CONFIG.palette.cyan, 1.8));
  for (const y of [3.4, 6.2, 9]) b.push(colorer(new BoxGeometry(2.6, .16, .3).translate(0, y, 2), 0x3a3038));
  for (const x of [-.6, .6]) b.push(colorer(new BoxGeometry(.10, 10.4, .3).translate(x, 6.6, 2), 0x3a3038));
  return mergeGeometries(b)!;
}

export function creerTour(piste: Piste, anisotropie: number, points: Points, sources: Source[], lampes: Vector3[]) {
  const groupe = new Group(), semis: Semis[] = [], objet = materiauObjet(), droit = materiauObjet({ droit: true }), q = new Quaternion(), p = new Vector3(), r = hasard(1889);
  const ajouter = (geo: BufferGeometry, mat: ConstructorParameters<typeof Mesh>[1], ordre = 0) => { const m = new Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ordre; groupe.add(m); return m; };
  const lampe = (v: Vector3, t: number, force: number, c: Color, reflet = false, hauteur = 6) => { points.push({ p: v, c, t, reflet }); if (force) sources.push({ x: v.x, z: v.z, couleur: c, force, hauteur }); };
  const { x: X, z: Z } = PARVIS;

  // --- La tour : quatre quarts instanciés, en deux niveaux de détail
  const fers = materiauFers(treillis(anisotropie)), plein = materiauPlein(), instances = (g: BufferGeometry, mat: typeof fers, l: Matrix4[], ordre: number) => {
    const m = new InstancedMesh(g, mat, l.length); l.forEach((x, i) => m.setMatrixAt(i, x));
    m.position.set(X, 0, Z); m.frustumCulled = false; m.renderOrder = ordre; groupe.add(m); return m;
  };
  const quarts = [0, 1, 2, 3].map((k) => new Matrix4().makeRotationY(k * Math.PI / 2)), seul = [new Matrix4()];
  groupe.add(aura());
  const loin = instances(quart(true), fers, quarts, .45), pres = instances(quart(false), fers, quarts, .45);
  const volumes = instances(lumineux(new BoxGeometry(1, 1, 1), .16), plein, poutres(), 0);
  instances(etages(), plein, seul, 0);
  const socles: BufferGeometry[] = [];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const cx = X + sx * 33, cz = Z + sz * 33;
    socles.push(colorer(new BoxGeometry(19.5, 1.6, 19.5).translate(cx, .7, cz), 0x9a9088, .02), colorer(new BoxGeometry(17.6, 1.4, 17.6).translate(cx, 2, cz), 0xa8a098, .04));
    for (const k of [0, 1, 2, 3]) socles.push(colorer(new BoxGeometry(17.8, .12, .12).translate(0, 2.55, 8.86).rotateY(k * Math.PI / 2).translate(cx, 0, cz), CONFIG.palette.cyan, 2.2));
    for (const [dx, dz] of [[-10.5, 0], [10.5, 0], [0, 10.5], [0, -10.5]]) sources.push({ x: cx + dx, z: cz + dz, couleur: sx > 0 ? CYAN : MAGENTA, force: 1.1, hauteur: 7 });
  }
  ajouter(mergeGeometries(socles)!, objet);
  for (let d = -32; d <= 32; d += 8) { sources.push({ x: X, z: Z + d, couleur: new Color(0x58a8d8), force: .16, hauteur: 9 }); lampes.push(new Vector3(X + (d % 16 ? 5 : -5), 9, Z + d)); }

  // --- Seine, murs de quai et ponts
  groupe.add(fleuve(anisotropie));
  const pierre: BufferGeometry[] = [...pont(PARVIS.ponts[0], 20.5), ...pont(PARVIS.ponts[1], 21)];
  for (const [z, s] of [[rive0, -1], [rive1, 1]]) for (let x = -420; x < 620; x += 40) {
    if (PARVIS.ponts.some((k) => Math.abs(x + 20 - k) < 26)) { pierre.push(colorer(new BoxGeometry(40, 6.2, .8).translate(x + 20, EAU + 2.8, z + s * .4), 0x7c7670, .02)); continue; }
    pierre.push(colorer(new BoxGeometry(40, 6.6, .8).translate(x + 20, EAU + 3.2, z + s * .4), 0x7c7670, .02), colorer(new BoxGeometry(40, .35, 1.3).translate(x + 20, .7, z + s * .5), 0xa09890, .03));
    for (const k of [10, 30]) lampe(new Vector3(x + k, 4.4, z + s * 3), .9, .9, AMBRE);
  }
  ajouter(mergeGeometries(pierre)!, objet);

  // --- Trocadéro : deux ailes courbes, puis des bassins en cascade le long de la descente
  const travees: Matrix4[] = [];
  for (const s of [1, -1]) for (let i = 0; i < 24; i++) {
    const a = i / 23 * 1.12, x = s * (31 + 74 * (1 - Math.cos(a)) * 1.25), z = -128 + 96 * Math.sin(a), cap = s > 0 ? -Math.PI / 2 - a * .95 : Math.PI / 2 + a * .95;
    travees.push(new Matrix4().compose(p.set(x + s * 6, 0, z), q.setFromAxisAngle(Y, cap), UN));
    if (i % 3 === 1) sources.push({ x: x - s * 1, z: z + 2, couleur: AMBRE, force: 1, hauteur: 6 });
  }
  // Sur téléphone, le palais est d'un seul tenant : sans anticrénelage, les marches entre travées se voyaient
  if (telephone()) ajouter(ailes(piste), droit); else semis.push(new Semis(travee(), droit, travees, { rayon: 9, portee: 420 }));
  const bassins: Matrix4[] = [], jets: { p: Vector3; h: number }[] = [];
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) {
    const x = s * 27.5, z = -34 + i * 12;
    bassins.push(new Matrix4().compose(p.set(x, 0, z), q.identity(), UN));
    for (const k of [-3, 3]) jets.push({ p: new Vector3(x, piste.hauteur(x, z) + .5, z + k), h: 3.4 + 1.6 * Math.sin(i * .8) });
    sources.push({ x, z, couleur: s > 0 ? CYAN : MAGENTA, force: .8, hauteur: 5 });
  }
  semis.push(new Semis(mergeGeometries([
    colorer(new BoxGeometry(8, 2.6, 11.6).translate(0, -.75, 0), 0x9a9088, .03), colorer(new BoxGeometry(7, .1, 10.6).translate(0, .58, 0), 0x1c6a90, .55),
    ...[1, -1].map((s) => colorer(new BoxGeometry(.12, .12, 11.6).translate(s * 4, .5, 0), CONFIG.palette.cyan, 1.4)),
  ])!, droit, bassins, { rayon: 8, portee: 380 }));
  const jet = new InstancedMesh(mergeGeometries([0, 1].map((k) => new PlaneGeometry(1, 1).translate(0, .5, 0).rotateY(k * Math.PI / 2)))!, materiau({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: 'varying vec2 q; varying float vD, g; void main() { q = uv; g = instanceMatrix[3].z; vec4 m = viewMatrix * instanceMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec2 q; varying float vD, g; void main() {
      float x = abs(q.x - .5) * 2., l = .10 + .55 * pow(q.y, 2.2), f = .6 + .4 * hash(vec3(floor(q.x * 26.), floor(q.y * 18. - temps * 13. + g), g));
      gl_FragColor = vec4(mix(cyan, vec3(1.), .45) * f * smoothstep(l, l * .3, x) * smoothstep(1., .75, q.y) * (.75 - .35 * q.y) * exp(-vD * .004), 1.); }`,
  }), jets.length), tmp = new Matrix4();
  jets.forEach((j, i) => jet.setMatrixAt(i, tmp.makeScale(1.5, j.h, 1.5).setPosition(j.p)));
  jet.frustumCulled = false; jet.renderOrder = 2; groupe.add(jet);

  // --- Champ-de-Mars : allées d'arbres, lanternes, miroir d'eau dans l'axe
  const arbres: Matrix4[] = [], feux: Matrix4[] = [], libre = (x: number, z: number, m: number) => { const t = piste.reperer(x, z); return Math.hypot(x - piste.x[t.indice], z - piste.z[t.indice]) > piste.demiLargeur + m; };
  for (const x of [24, 32, 74, 82]) for (let z = 440; z < 770; z += 10) if (libre(x, z, 12)) arbres.push(new Matrix4().compose(p.set(x + r() - .5, 0, z + r() * 2), q.setFromAxisAngle(Y, r() * 6.28), new Vector3().setScalar(.95 + r() * .3)));
  for (const x of [-60, -48, 48, 60]) for (let z = 236; z < 286; z += 9) if (libre(x, z, 12)) arbres.push(new Matrix4().compose(p.set(x, 0, z), q.setFromAxisAngle(Y, r() * 6.28), UN));
  semis.push(new Semis(arbre(), materiauObjet({ feuillage: feuillage() }), arbres, { rayon: 4, portee: 300, loin: { geo: arbre(true), distance: 62 } }));
  for (const x of [40, 66]) for (let z = 436; z < 770; z += 20) if (libre(x, z, 11)) { feux.push(new Matrix4().makeTranslation(x, 0, z)); lampe(new Vector3(x, 4.3, z), .85, .9, AMBRE); }
  semis.push(new Semis(lanterne(), objet, feux, { rayon: 4, portee: 380 }));

  // --- Mouvement : ondes, mélange des couleurs, feu d'artifice
  const feu = new Artifice(), O = LUEUR.ondeTour.value, W = LUEUR.poidsEchos.value;
  groupe.add(feu.maillage);
  let nes = 0;
  return {
    groupe, semis,
    /** `reel` : durée sans ralenti ; `echos` : nombre d'échos en piste. */
    animer(dt: number, reel: number, echos: number) {
      if (!echos) O.y = 0;
      nes = echos;
      for (let i = 0; i < 4; i++) W.setComponent(i, amortir(W.getComponent(i), i < nes ? 1 : 0, .8, dt));
      LUEUR.partEchos.value = amortir(LUEUR.partEchos.value, T.partEchos[Math.min(nes, 4)], .7, dt);
      if (O.y > 0) {
        O.x += dt * (HAUT + 30) / (CONFORT.calme ? T.onde.dureeCalme : T.onde.duree);
        if (O.x > HAUT + 20) O.y = Math.max(0, O.y - dt * 1.1);
      }
      feu.animer(reel);
      const d = Math.hypot(COMMUN.oeil.value.x - X, COMMUN.oeil.value.z - Z), proche = d < T.distanceDetail * DETAIL.loin;
      pres.visible = proche; loin.visible = !proche; volumes.visible = proche;
    },
    /** Un écho naît : une onde de sa couleur part des pieds. */
    naitre(couleur: number) { LUEUR.ondeTourC.value.setHex(couleur); O.set(0, CONFORT.calme ? .22 : 1, CONFORT.calme ? 34 : 9, 0); },
    arrivee(oui: boolean) { if (oui) feu.tirer(); else feu.eteindre(); },
  };
}
