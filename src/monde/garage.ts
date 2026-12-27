import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, FogExp2, HemisphereLight, Mesh,
  MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, TorusGeometry, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { CONFIG } from '../config';
import { allumage } from '../cinema/cinema';
import { amortir, borner } from '../coeur/maths';
import { COMMANDES_NEUTRES, type Vehicule } from '../conduite/vehicule';
import type { Voiture } from '../voiture/voiture';
import { COMMUN } from './commun';

/** Atelier sous une arche de pont, ouvert sur la ville au fond. Demi-largeur, hauteur des murs, flèche de la voûte. */
const L = 6.4, H = 2.0, F = 3.1, AVANT = 10, FOND = -9, QUAI = -13;
/** Façades de l'autre rive. */
const LOIN = -66;
const ARCS = [-8.6, -4.6, -.6, 3.4, 7.4];
const v3 = (c: number, k = 1) => { const x = new Color(c).multiplyScalar(k); return `vec3(${x.r.toFixed(4)}, ${x.g.toFixed(4)}, ${x.b.toFixed(4)})`; };

/** Lumière de l'atelier : bandeaux ambrés au pied des arcs, enseigne, nuit bleue venue du fond. */
const LUMIERE = /* glsl */ `
  const vec3 AMBRE = ${v3(0xffa45c)};
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float bruit(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y); }
  vec3 eclairage(vec3 p, vec3 n) {
    vec3 l = vec3(.010, .013, .030);
    for (int i = 0; i < 5; i++) {
      float d = abs(p.z - (-8.6 + 4. * float(i))) - .36;
      l += AMBRE * (.62 / (1. + d * d * 7.) + .115 / (1. + d * d * .6));
    }
    // Tubes suspendus au-dessus de la voiture
    vec3 t = vec3(0., 3.9, clamp(p.z, -2.4, 2.4)) - p; float r2 = dot(t, t);
    l += vec3(.80, .90, 1.) * 1.5 * max(dot(n, t) / sqrt(r2), 0.) / (1. + r2 * .35);
    // Enseigne du mur de droite
    vec3 e = vec3(${(L - .3).toFixed(1)}, 1.9, -3.0) - p;
    l += vec3(1., .16, .42) * .55 / (1. + dot(e, e) * .8);
    l += vec3(.10, .20, .62) * .22 * exp(-max(p.z - ${FOND.toFixed(1)}, 0.) * .30) * max(.35 - n.z * .8, .12);
    return l;
  }`;

/** L'autre rive : façades haussmanniennes, fenêtres allumées et réverbères. p : mètres le long du quai, hauteur. */
const RIVE = /* glsl */ `
  vec4 rive(vec2 p) {
    float id = floor(p.x / 11.), u = p.x - id * 11., h = 9.5 + 3.6 * hash2(vec2(id, 1.)), toit = h + 2.6 - .5 * smoothstep(1.2, 0., min(u, 11. - u)) * 2.;
    vec3 c; float a = step(p.y, toit);
    float chem = step(abs(u - 1.4 - 7. * hash2(vec2(id, 5.))), .75) * step(p.y, toit + 1.3); a = max(a, chem);
    vec2 g = vec2(u / 1.57, p.y / 2.35), i = floor(g), f = fract(g);
    float s = hash2(i + id * 17.), allume = step(.60, s) * step(p.y, h);
    float vitre = smoothstep(.24, .30, f.x) * smoothstep(.76, .70, f.x) * smoothstep(.16, .22, f.y) * smoothstep(.86, .80, f.y);
    c = (p.y < h ? vec3(.085, .066, .056) * (.8 + .4 * hash2(vec2(id, 9.))) * (.5 + 1.9 * exp(-p.y * .22)) : vec3(.020, .026, .050));
    c = mix(c, allume > 0. ? mix(vec3(1., .55, .22), vec3(.75, .72, .62), step(.93, s)) * (.45 + 1.1 * fract(s * 37.)) : vec3(.010, .014, .028), vitre * step(p.y, h));
    // Balcons filants et corniche
    c *= 1. - .5 * step(abs(p.y - h), .14); c *= 1. - .45 * step(fract(p.y / 4.7), .05) * step(p.y, h);
    if (p.y < .0) c = vec3(.10, .072, .050) * (.7 + .3 * hash2(floor(vec2(p.x / .9 + .5 * mod(floor(p.y / .4), 2.), p.y / .4)))) * (1. + p.y * .3);
    float l = (fract(p.x / 7.) - .5) * 7.; vec2 q = vec2(l, p.y - 2.9); float d = length(q);
    c += vec3(1., .50, .16) * (.22 / (.05 + d * d * .55) * .30 + 5. * smoothstep(.20, .10, d)) * step(0., p.y + 1.);
    a = max(a, smoothstep(.26, .2, d));
    return vec4(c, a);
  }`;

/** Profil de la voûte : point, normale vers l'intérieur et longueur parcourue. `retrait` : vers l'intérieur. */
function profil(retrait: number) {
  const pts: [number, number, number, number, number][] = [], l = L - retrait, f = F - retrait;
  const N = 40;
  for (let i = 0; i <= 6; i++) pts.push([-l, H * i / 6, 1, 0, 0]);
  for (let i = 1; i < N; i++) { const a = Math.PI * (1 - i / N), x = Math.cos(a), y = Math.sin(a), n = Math.hypot(x / l, y / f); pts.push([x * l, H + y * f, -x / l / n, -y / f / n, 0]); }
  for (let i = 6; i >= 0; i--) pts.push([l, H * i / 6, -1, 0, 0]);
  for (let i = 1; i < pts.length; i++) pts[i][4] = pts[i - 1][4] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return pts;
}
/** Nappe tendue entre deux profils. */
function nappe(a: ReturnType<typeof profil>, za: number, b: ReturnType<typeof profil>, zb: number, normaleZ = 0): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  a.forEach((p, i) => {
    const q = b[i];
    pos.push(p[0], p[1], za, q[0], q[1], zb);
    for (let k = 0; k < 2; k++) nor.push(normaleZ ? 0 : p[2], normaleZ ? 0 : p[3], normaleZ);
    uv.push(p[4], za, p[4], zb);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const pierre = (motif: string) => new ShaderMaterial({
  side: DoubleSide,
  vertexShader: 'varying vec3 p, n; varying vec2 q; void main() { p = position; n = normal; q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `varying vec3 p, n; varying vec2 q; ${LUMIERE}
    void main() {
      vec3 N = normalize(n), l = eclairage(p, N), c; float f = max(fwidth(q.x), fwidth(q.y));
      ${motif}
      // Coulures d'humidité, plus sombres et brillantes
      float coule = smoothstep(.55, .8, bruit(vec2(p.z * 1.7, p.y * .22))) * smoothstep(4.6, 1., p.y);
      gl_FragColor = vec4(c * l * (1. - .45 * coule) + l * coule * .02, 1.);
    }`,
});
const briques = () => pierre(/* glsl */ `
      vec2 b = vec2(q.y / .44, q.x / .135); b.x += .5 * mod(floor(b.y), 2.);
      vec2 i = floor(b), r = fract(b), k = vec2(.03, .09) + f * vec2(1.6, 5.);
      float joint = min(smoothstep(0., k.x, min(r.x, 1. - r.x)), smoothstep(0., k.y, min(r.y, 1. - r.y)));
      float h = hash2(i), net = clamp(1.3 - f * 16., 0., 1.);
      vec3 teinte = mix(vec3(.30, .125, .070), vec3(.16, .080, .070), h) * (.75 + .5 * bruit(q * 9.));
      c = mix(vec3(.105, .085, .080), teinte, mix(.8, joint, net));`);
const arcs = () => pierre(/* glsl */ `
      float s = q.x / .62, r = fract(s), joint = smoothstep(0., .018 + f * 1.6, min(r, 1. - r));
      c = vec3(.34, .29, .235) * (.72 + .3 * hash2(vec2(floor(s), 3.)) + .22 * bruit(vec2(q.x * 14., p.z * 14.))) * mix(.35, 1., joint);`);

/** Mobilier d'atelier : couleur par objet, même lumière que les murs. */
const matObjet = () => new ShaderMaterial({
  vertexShader: 'attribute vec3 color; varying vec3 p, n, c; void main() { p = position; n = normal; c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `varying vec3 p, n, c; ${LUMIERE}
    void main() {
      vec3 N = normalize(n), V = normalize(cameraPosition - p), l = eclairage(p, N);
      gl_FragColor = vec4(c * l + l * .10 * pow(1. - abs(dot(N, V)), 4.), 1.);
    }`,
});

function mobilier() {
  const parts: BufferGeometry[] = [];
  const poser = (g: BufferGeometry, c: number) => {
    const x = g.toNonIndexed(), k = new Color(c), n = x.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3);
    x.deleteAttribute('uv');
    x.setAttribute('color', new BufferAttribute(a, 3));
    parts.push(x);
  };
  const boite = (l: number, h: number, p: number, x: number, y: number, z: number, c: number) => poser(new BoxGeometry(l, h, p).translate(x, y + h / 2, z), c);
  // Piles de pneus
  const pneu = (x: number, y: number, z: number) => { poser(new TorusGeometry(.27, .115, 10, 28).rotateX(Math.PI / 2).scale(1, 1.05, 1).translate(x, y + .12, z), 0x17191f); };
  for (const [x, z, n] of [[5.2, -6.6, 4], [5.55, -5.75, 3], [4.55, -7.3, 2], [-5.3, -6.9, 3]]) for (let i = 0; i < n; i++) pneu(x + .03 * Math.sin(i * 5 + x), i * .245, z + .03 * Math.cos(i * 7));
  // Servantes d'atelier à tiroirs
  for (const [x, z, c] of [[5.65, -.9, 0x8c1a26], [5.65, .15, 0x8c1a26], [-5.65, -3.4, 0x1c4a86]]) {
    boite(.55, .92, .95, x, .1, z, c); boite(.60, .04, 1.0, x, 1.02, z, 0x2a2d36);
    const s = Math.sign(x);
    for (let i = 0; i < 5; i++) boite(.02, .014, .7, x - s * .285, .22 + i * .165, z, 0xc8d0e0);
  }
  // Établi, étagères et bidons
  boite(.8, .07, 3.2, -5.75, .88, .4, 0x6b4a2c);
  for (const z of [-1.0, 1.8]) boite(.7, .88, .08, -5.75, 0, z, 0x20242e);
  for (const y of [1.55, 2.0]) boite(.36, .04, 2.8, -6.1, y, .4, 0x343a48);
  [0x19667a, 0xa3541c, 0x3a3f4e, 0x8a1f3a, 0x2c5a3a, 0x3a3f4e, 0x9a8a2a].forEach((c, i) => boite(.2, .16 + .1 * ((i * 7) % 3) / 2, .2, -6.05, 1.59, -.75 + i * .38, c));
  [0x3a3f4e, 0x7a2a5a, 0x19667a, 0x3a3f4e, 0xa3541c].forEach((c, i) => boite(.22, .2, .3, -6.05, 2.04, -.6 + i * .5, c));
  for (const [x, z, c] of [[-5.2, 4.2, 0x1c4a86], [-5.75, 4.7, 0x30343f]]) for (const [y, r, h] of [[0, .29, .86], [.28, .305, .03], [.56, .305, .03]]) poser(new CylinderGeometry(r, r, h, 28).translate(x, y + h / 2, z), c);
  // Bordure du quai et garde-corps, dehors
  boite(20, .10, .4, 0, 0, QUAI + .2, 0x8a8478);
  for (const y of [.52, .96]) boite(20, .035, .035, 0, y, QUAI + .25, 0x2a2f3c);
  for (let x = -9; x <= 9; x += 1.5) boite(.045, .92, .045, x, .08, QUAI + .25, 0x2a2f3c);
  // Rampes suspendues
  for (const s of [1, -1]) { boite(.12, .06, 4.4, 1.5 * s, 3.98, 1.2, 0x15171d); for (const z of [-.6, 3]) boite(.012, 1.2, .012, 1.5 * s, 4.0, z, 0x15171d); }
  const g = mergeGeometries(parts);
  if (!g) throw new Error('Mobilier du garage impossible');
  return g;
}

const lueur = (c: number, k: number) => { const m = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide }); m.fog = false; return m; };

/** Sol de béton ciré, mouillé par endroits, et plateau tournant bordé d'un anneau de la couleur des néons. */
const solGarage = {
  name: 'sol du garage',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, neon: { value: new Color() }, tour: { value: 0 }, eclat: { value: 1 } },
  vertexShader: 'uniform mat4 textureMatrix; varying vec4 u; varying vec3 p; void main() { u = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec3 neon; uniform float tour, eclat; varying vec4 u; varying vec3 p; ${LUMIERE}
    void main() {
      vec2 x = p.xz; float r = length(x), d = distance(cameraPosition, p);
      bool dehors = p.z < ${(FOND - .2).toFixed(1)};
      vec3 V = normalize(cameraPosition - p), l = eclairage(p, vec3(0., 1., 0.));
      float g = bruit(x * 3.) * .5 + bruit(x * 11.) * .3 + bruit(x * 43.) * .2;
      float eau = smoothstep(.50, .62, bruit(x * .62 + 4.7) * .75 + bruit(x * 2.1) * .25);
      vec3 beton = vec3(.115, .118, .130) * (.55 + .75 * g);
      vec2 joint = abs(fract(x / 3.2 + .5) - .5) * 3.2; beton *= .55 + .45 * smoothstep(.0, .02 + d * .0015, min(joint.x, joint.y));
      float rugueux = mix(.022, .005, eau), force = mix(.42, 1., eau);
      if (dehors) {
        vec2 b = x / vec2(.24, .16); b.x += .5 * mod(floor(b.y), 2.); vec2 f = fract(b);
        beton = vec3(.10, .11, .14) * (.5 + .7 * hash2(floor(b))) * smoothstep(0., .25, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * 2.);
        l = vec3(.11, .10, .14); eau = .7; force = .85; rugueux = .012;
      }
      // Plateau : tôle larmée qui tourne avec la voiture
      float plateau = smoothstep(3.02, 3.0, r);
      if (r < 3.05) {
        float c = cos(tour), s = sin(tour); vec2 q = mat2(c, s, -s, c) * x;
        vec2 t = q * 9.; float pair = mod(floor(t.x) + floor(t.y), 2.); t = fract(t) - .5; if (pair > .5) t = t.yx;
        float larme = smoothstep(.09, .04, length(t * vec2(1., .32))) * smoothstep(9., 5., d);
        float cercles = smoothstep(.02, .008, abs(r - 2.72)) + smoothstep(.02, .008, abs(r - 1.05));
        float rayons = smoothstep(.016, .006, abs(sin(atan(q.y, q.x) * 4.)) * r * .25) * step(1.05, r) * step(r, 2.72);
        vec3 tole = vec3(.060, .064, .074) * (1. + 1.3 * larme) * (1. - .75 * max(cercles, rayons));
        beton = mix(beton, tole, plateau); rugueux = mix(rugueux, .006 + .010 * larme, plateau); force = mix(force, .62, plateau);
      }
      float F = .045 + .95 * pow(1. - max(V.y, 0.), 5.);
      vec2 o = (vec2(bruit(x * 3.1), bruit(x * 3.1 + 9.)) - .5) * rugueux * vec2(.45, .8);
      // Reflet étalé en hauteur, comme sur toute surface un peu mate
      vec3 m = vec3(0.); vec2 e = u.xy / u.w + o; float t = hash2(gl_FragCoord.xy) - .5;
      for (int i = 0; i < 14; i++) { float k = (float(i) - 6.5 + t) / 7.; m += min(texture2D(tDiffuse, e + vec2(k * .10 * (mod(float(i), 2.) - .5) * 4., k) * rugueux * 1.6).rgb, vec3(6.)) * (1. - .7 * k * k); }
      vec3 c = beton * l * 1.15 + m / 10.9 * min(F * 2.6 + .10, 1.) * force;
      // Anneau lumineux et sa lueur
      float an = abs(r - 3.09);
      c += neon * eclat * (3.2 * smoothstep(.022 + d * .0012, .010, an) + .16 * exp(-an * 3.2) + .05 * exp(-an * .9)) * (r < 3.0 ? .55 : 1.);
      gl_FragColor = vec4(c, 1.);
    }`,
};

/** Studio vu dans la peinture : deux grandes rampes froides, arcs ambrés sur les côtés, nuit bleue au fond. */
function refletsStudio(rendu: WebGLRenderer) {
  const s = new Scene();
  s.background = new Color(0x090a10);
  const panneau = (c: number, k: number, l: number, h: number, p: number, x: number, y: number, z: number) => { const m = new Mesh(new BoxGeometry(l, h, p), new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  panneau(0x101218, 1, 60, .5, 60, 0, -3, 0);
  for (const c of [1, -1]) {
    panneau(0xdfeaff, 5.5, 1.1, .2, 13, 3.4 * c, 8, 0);
    panneau(0x3a2418, 1, .5, 9, 40, 14 * c, 4, 0);
    for (const z of [-16, -8, 0, 8, 16]) panneau(0xffa45c, 2.4, .4, 9, .8, 13.4 * c, 3.5, z);
  }
  // Lueur du sol : elle détache les jantes et les bas de caisse
  for (const c of [1, -1]) panneau(0xb8b4b0, .45, .4, 1.6, 26, 12 * c, -1.2, 0);
  panneau(0xff2a6a, 2.2, .4, 2.2, 5, 13, 2.6, -5);
  panneau(0x2c50b8, 1.5, 22, 9, .4, 0, 4, -20);
  panneau(0x8a93b0, 1.1, 14, 4, .4, 0, 6, 20);
  const g = new PMREMGenerator(rendu), t = g.fromScene(s, .012, .1, 100).texture;
  g.dispose();
  return t;
}

/** Le garage : une scène à part, où la voiture tourne sur son plateau. */
export class Garage {
  readonly scene = new Scene();
  readonly reflets: Texture;
  private readonly sol: Reflector;
  private readonly rideau: ShaderMaterial;
  private lacet = .62;
  private elan = 0;
  private hauteur = 1.15;
  private hauteurVisee = 1.15;
  private recul = 1;
  private reculVise = 1;
  private depuisGeste = 9;
  /** Temps écoulé depuis l'arrivée de la voiture : allumage, puis lumière stable. */
  private t = 0;
  private readonly calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Voiture à l'arrêt, roues un peu braquées. */
  private readonly arret = { ...COMMANDES_NEUTRES, vitesse: 0, direction: .75, glisse: 0, drift: 0, choc: 0, coteMur: 0, relance: 0, accelLaterale: 0, accelLongitudinale: 0, frein: 0, nitroActive: false } as unknown as Vehicule;

  constructor(rendu: WebGLRenderer, private readonly ciel: Object3D) {
    const s = this.scene;
    this.reflets = s.environment = refletsStudio(rendu);
    // Même recette de matériaux que la course (brume, une lumière d'ambiance) : aucun programme à recompiler
    s.fog = new FogExp2(CONFIG.palette.brume, .0005);
    s.add(new HemisphereLight(0x98a0cc, 0x2a2434, .8));
    const mur = profil(0), arc = profil(.32);
    s.add(new Mesh(nappe(mur, AVANT, mur, FOND), briques()));
    const pierres: BufferGeometry[] = [], leds: BufferGeometry[] = [], pres = profil(.05), loin = profil(.10);
    for (const z of ARCS) {
      pierres.push(nappe(arc, z + .36, arc, z - .36), nappe(mur, z + .36, arc, z + .36, 1), nappe(mur, z - .36, arc, z - .36, -1));
      for (const k of [1, -1]) leds.push(nappe(pres, z + .375 * k, loin, z + .375 * k, k));
    }
    s.add(new Mesh(mergeGeometries(pierres)!, arcs()), new Mesh(mergeGeometries(leds)!, lueur(0xffa45c, 3.4)), new Mesh(mobilier(), matObjet()));
    s.add(new Mesh(mergeGeometries([1, -1].map((k) => new BoxGeometry(.07, .03, 4.2).translate(1.5 * k, 3.955, 1.2)))!, lueur(0xdfeaff, 5)));

    // Enseigne : la voiture et ses quatre échos, en cinq traits penchés
    [0xeef4ff, ...CONFIG.echos.couleurs].forEach((c, i) => {
      const z = -4.0 + i * .52, h = 1.5 - i * .17;
      s.add(new Mesh(new CylinderGeometry(.032, .032, h, 10).rotateX(.42).translate(L - .16, 1.95, z), lueur(c, i ? 4 : 3)));
    });

    this.sol = new Reflector(new PlaneGeometry(40, 10 - QUAI), { textureWidth: 960, textureHeight: 540, multisample: 2, clipBias: .002, shader: solGarage });
    this.sol.rotation.x = -Math.PI / 2;
    this.sol.position.z = (10 + QUAI) / 2;
    s.add(this.sol);
    // Le fleuve et l'autre rive
    const fond = new Mesh(new PlaneGeometry(150, 24).translate(0, 10.4, LOIN), new ShaderMaterial({
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 p; ${LUMIERE} ${RIVE} void main() { vec4 c = rive(p.xy - vec2(0., .2)); if (c.a < .5) discard; gl_FragColor = vec4(mix(c.rgb, vec3(.030, .028, .055), .22), 1.); }`,
    }));
    const eau = new Mesh(new PlaneGeometry(150, QUAI - LOIN).rotateX(-Math.PI / 2).translate(0, -1.4, (QUAI + LOIN) / 2), new ShaderMaterial({
      uniforms: { temps: COMMUN.temps },
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 p; uniform float temps; ${LUMIERE} ${RIVE}
        void main() {
          vec3 V = normalize(p - cameraPosition), c = vec3(0.);
          float o = bruit(vec2(p.x * .8, p.z * 2.2 + temps * .6)) - .5, o2 = bruit(vec2(p.x * 2.3 - temps * .4, p.z * 5.)) - .5;
          for (int i = 0; i < 6; i++) {
            float k = float(i) / 5.; vec3 R = normalize(vec3(V.x + o * .10, -V.y + .012 + (k + o2 * .4) * .16, V.z)); float t = (${LOIN.toFixed(1)} - p.z) / R.z;
            vec4 r = rive(vec2(p.x + R.x * t, R.y * t)); c += mix(vec3(.040, .030, .055), min(r.rgb, vec3(3.)), r.a);
          }
          gl_FragColor = vec4(vec3(.006, .010, .020) + c / 6. * .75, 1.);
        }`,
    }));
    s.add(fond, eau);
    // Pluie devant l'ouverture
    this.rideau = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { temps: { value: 0 } },
      vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 q; uniform float temps; ${LUMIERE}
        void main() {
          float a = 0.;
          for (int i = 0; i < 3; i++) {
            float e = 34. + 23. * float(i), c = floor(q.x * e), v = 5. + 2.5 * hash2(vec2(c, float(i)));
            float y = q.y * .42 + temps * v * .42 + hash2(vec2(c, 7. + float(i))) * 9.;
            a += smoothstep(.90, 1., fract(y)) * step(.62, hash2(vec2(c, floor(y)))) * (1. - abs(fract(q.x * e) - .5) * 2.);
          }
          gl_FragColor = vec4(vec3(.13, .14, .20) * a, 1.);
        }`,
    });
    const pluie = new Mesh(new PlaneGeometry(2 * L, H + F).translate(0, (H + F) / 2, 0), this.rideau);
    pluie.position.z = FOND - .5;
    pluie.renderOrder = 4;
    s.add(pluie);
  }

  /** Miroir du sol plus petit sur une machine à la peine. */
  set leger(oui: boolean) { this.sol.getRenderTarget().setSize(oui ? 512 : 960, oui ? 288 : 540); }

  entrer(v: Voiture) { this.scene.add(this.ciel); this.lacet = .62; this.elan = 0; this.hauteur = this.hauteurVisee = 1.15; this.recul = this.reculVise = 1; this.depuisGeste = 0; this.accueillir(v); }

  /** Pose une voiture sur le plateau. */
  accueillir(v: Voiture) {
    this.t = 0;
    this.rodage.delete(v);
    v.groupe.scale.setScalar(1);
    v.environner(this.reflets);
    v.refletVisible = v.faisceauVisible = false;
    v.groupe.position.set(0, 0, 0);
    v.poserAuSol();
    this.scene.add(v.groupe);
  }

  /** Voitures à dessiner une première fois, minuscules, pour que la carte graphique reçoive leurs géométries ; images restantes. */
  private readonly rodage = new Map<Voiture, number>();
  roder(v: Voiture) {
    v.groupe.position.set(0, .5, 0);
    v.groupe.scale.setScalar(.001);
    this.scene.add(v.groupe);
    this.rodage.set(v, 2);
  }
  /** Une voiture choisie entre-temps a déjà quitté cette liste. */
  private avancerRodage() {
    for (const [v, n] of this.rodage) {
      if (n > 0) { this.rodage.set(v, n - 1); continue; }
      this.rodage.delete(v);
      v.groupe.scale.setScalar(1);
      v.groupe.removeFromParent();
    }
  }

  /** Glisser fait tourner le plateau et monte la caméra. */
  tourner(dx: number, dy: number) { this.lacet += dx * .007; this.elan = borner(dx * .10, -1.6, 1.6); this.hauteurVisee = borner(this.hauteurVisee + dy * .008, .45, 3.4); this.depuisGeste = 0; }
  zoomer(k: number) { this.reculVise = borner(this.reculVise * k, .68, 1.12); this.depuisGeste = 0; }

  mettreAJour(dt: number, v: Voiture, neon: Color, camera: PerspectiveCamera) {
    this.avancerRodage();
    this.t += dt;
    this.depuisGeste += dt;
    this.elan = amortir(this.elan, 0, 4, dt);
    const seul = this.calme ? 0 : .14 * borner((this.depuisGeste - 2.5) / 2, 0, 1);
    this.lacet += (this.elan + seul) * dt;
    const g = v.groupe;
    g.rotation.set(0, this.lacet, 0);
    // Une lumière instable et brève à l'arrivée, sans flash si l'on préfère le calme
    const a = this.calme ? 1 : allumage(this.t - .12);
    v.neons = a;
    v.phares = .34 * a;
    v.mettreAJour(this.arret, dt);
    g.updateMatrixWorld();

    // À gauche le panneau de réglages, à droite la voiture ; en hauteur, la voiture passe au-dessus du panneau
    const c = camera, large = c.aspect > 1.15;
    this.hauteur = amortir(this.hauteur, this.hauteurVisee, 7, dt);
    this.recul = amortir(this.recul, this.reculVise, 7, dt);
    c.position.set(0, this.hauteur, (large ? 9.3 : 10.5) * this.recul);
    c.up.set(0, 1, 0);
    c.lookAt(0, large ? .72 : .6, 0);
    c.fov = large ? 33 : Math.min(70, 30 / Math.max(c.aspect, .45));
    c.updateProjectionMatrix();
    c.projectionMatrix.elements[large ? 8 : 9] -= large ? .30 : .42;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
    // Lampes dont le reflet file sur la peinture : les deux rampes et un arc
    const l = COMMUN.lampes.value;
    l.forEach((x) => { x.w = 0; });
    l[0].set(1.5, 3.95, 0, .5); l[1].set(-1.5, 3.95, 0, .5); l[2].set(-5.5, 3.2, 3.4, .7);
    v.eclairer(c.position);
    const u = (this.sol.material as ShaderMaterial).uniforms;
    u.neon.value.copy(neon);
    u.tour.value = this.lacet;
    u.eclat.value = a;
    this.rideau.uniforms.temps.value = (this.rideau.uniforms.temps.value + dt) % 600;
  }
}
