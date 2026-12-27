import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, LinearMipmapLinearFilter,
  Matrix4, Mesh, Path, PlaneGeometry, Quaternion, SRGBColorSpace, Shape, SphereGeometry, Vector3, Vector4,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { SOL, materiau, materiauObjet, type Source } from './commun';
import { balayer, halos, type Immeuble, type Points } from './decor';
import { colorer } from './geometrie';
import { citadine } from './mobilier';
import type { Piste } from './piste';
import { Semis } from './semis';

const Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1);
const AMBRE = new Color(CONFIG.palette.ambre), CYAN = new Color(CONFIG.palette.cyan), MAGENTA = new Color(CONFIG.palette.magenta), BLANC = new Color(0xcfe0ff), ROUGE = new Color(0xff2030);
/** Teintes des tunnels : le premier ambré, le second bleu nuit. */
const TEINTES = [new Color(1, .50, .17), new Color(.36, .62, 1)];
const BETON = 0x6c6e78, ACIER = 0x262c38;
/** Chaussée d'en face : début et largeur, comptés depuis le bord gauche de la route. */
export const EN_FACE = { debut: 2.6, largeur: 15 };
/** Un trait de lumière au plafond tous les `PAS_RAMPES` mètres. */
const PAS_RAMPES = 12;

export const tunnelsGLSL = (piste: Piste) => {
  const [a, b] = piste.definition.rapide!.tunnels;
  return new Vector4(a[0], a[1], b[0], b[1]);
};

/** Lumière des tunnels, partagée par la route, les murs et le plafond : chacun y lit les mêmes rampes, vues par reflet. */
export const GLSL_TUNNEL = /* glsl */ `
  uniform vec4 tunnels;
  float dansTunnel(float d) {
    return max(smoothstep(tunnels.x - 4., tunnels.x + 6., d) * smoothstep(tunnels.y + 4., tunnels.y - 6., d), smoothstep(tunnels.z - 4., tunnels.z + 6., d) * smoothstep(tunnels.w + 4., tunnels.w - 6., d));
  }
  vec3 teinteTunnel(float d) { return d < .5 * (tunnels.y + tunnels.z) ? vec3(${TEINTES[0].toArray().map((x) => x.toFixed(2))}) : vec3(${TEINTES[1].toArray().map((x) => x.toFixed(2))}); }
  float rampes(float e, float d, float flou) {
    float f = abs(abs(e) - 5.2), g = abs(fract(d / ${PAS_RAMPES}.) - .5) * ${PAS_RAMPES}.;
    return (1. - smoothstep(.16, .20 + flou, f)) * (1. - smoothstep(3.4 - flou, 3.5 + flou * 2., g)) / (1. + flou * 1.1);
  }
`;

/** Murs et plafond d'un tunnel : carrelage brillant qui reflète les rampes, ligne lumineuse, issues de secours. */
function materiauTunnel(piste: Piste, centre: number, demi: number) {
  return materiau({
    side: DoubleSide, uniforms: { tunnels: { value: tunnelsGLSL(piste) } },
    vertexShader: 'attribute vec3 rail; varying vec3 vR, vM; varying vec2 vS; varying float vD; void main() { vR = rail; vS = uv; vM = position; vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: GLSL_TUNNEL + /* glsl */ `
      varying vec3 vR, vM; varying vec2 vS; varying float vD; uniform vec3 auto; uniform vec2 poupe;
      void main() {
        vec3 tg = normalize(vec3(vR.y, 0., vR.z)), ga = vec3(tg.z, 0., -tg.x), Vm = normalize(oeil - vM), k = teinteTunnel(vS.y), c;
        vec3 V = vec3(dot(Vm, ga), Vm.y, dot(Vm, tg));
        float e = vR.x - ${centre.toFixed(2)}, d = vS.y, y = vM.y, net = exp(-vD * .02), onde1 = .5 + .5 * cos(6.28318 * (d / ${PAS_RAMPES}. - .5));
        if (y < 5.05) {
          vec2 q = vec2(d / 1.6, y / .8), f = fract(q); f = min(f, 1. - f) * vec2(1.6, .8);
          float carreau = hash(vec3(floor(q), 2.)), joint = smoothstep(.0, .035, min(f.x, f.y));
          vec3 base = mix(vec3(.055, .06, .08), vec3(.19, .185, .19), smoothstep(1.58, 1.62, y)) * (.82 + .3 * carreau) * mix(1., .5 + .5 * joint, net);
          c = base * (k * (.55 + .30 * onde1) * (.35 + .65 * y / 5.) * 1.5 + vec3(.02, .025, .05));
          // Reflet : le rayon repart vers l'intérieur et l'on regarde quelle rampe il touche
          vec3 R = vec3(V.x, -V.y, -V.z); R.z += (carreau - .5) * .05; R.y += (hash(vec3(floor(q), 6.)) - .5) * .02;
          float F = .06 + .94 * pow(1. - min(abs(V.x), 1.), 3.5);
          if (R.y > .003) { float t = (6.4 - y) / R.y; if (abs(e + R.x * t) < ${demi.toFixed(2)}) c += k * rampes(e + R.x * t, d + R.z * t, .30 + t * .03) * F * 6.5; }
          c += k * .10 * F * joint;
          // Lueur de ma voiture sur le mur
          vec2 r = vM.xz - auto.xz;
          c += (cyan * .20 + vec3(1., .03, .06) * .05 * poupe.x + vec3(.3, .5, 1.) * .4 * poupe.y) * exp(-dot(r, r) * .022) * exp(-y * .55);
          // Ligne lumineuse et issues de secours
          c += (e < 0. ? magenta : cyan) * (1.7 * (1. - smoothstep(.035, .035 + fwidth(y), abs(y - 4.4))) + .10 * exp(-abs(y - 4.4) * 3.));
          vec2 s = vec2((fract(d / 48.) - .5) * 48., y - 2.55);
          if (abs(s.x) < .75 && abs(s.y) < .32) c = vec3(.04, 1.05, .42) * (.35 + .65 * step(abs(s.y), .10) * step(abs(s.x), .5));
        } else {
          c = vec3(.075, .075, .085) * (.7 + .4 * hash(vec3(floor(d / 3.), floor(e / 3.), 1.))) * (k * (.45 + .35 * onde1) + .03);
          float g = fwidth(e) + .01;
          c += mix(k, vec3(1.), .30) * 5.5 * rampes(e, d, g) + k * .35 * exp(-abs(abs(e) - 5.2) * 1.8) * (.35 + .65 * onde1);
        }
        gl_FragColor = vec4(mix(k * .045 + brume * .3, c, exp(-vD * .0042)), 1.);
      }`,
  });
}

/** Bas-côtés, terre-plein et chaussée d'en face, d'un seul tenant. */
function materiauBords(piste: Piste) {
  const w = piste.demiLargeur, a = w + EN_FACE.debut, b = a + EN_FACE.largeur;
  return materiau({
    side: DoubleSide, uniforms: { tunnels: { value: tunnelsGLSL(piste) } },
    vertexShader: 'attribute vec3 rail; varying float vE; varying vec3 vM; varying vec2 vS; varying float vD; void main() { vE = rail.x; vS = uv; vM = position; vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: GLSL_TUNNEL + /* glsl */ `
      varying float vE, vD; varying vec3 vM; varying vec2 vS;
      void main() {
        vec3 o = ondeSol(vM.xz), L = lumiere(vM.xz) + o * .35, c; float d = vS.y, ae = abs(vE), T = dansTunnel(d);
        if (vE > ${a.toFixed(2)} && vE < ${b.toFixed(2)}) {
          float e = vE - ${a.toFixed(2)}, fe = fwidth(e) + .004, v = abs(fract(e / 5.) - .5) * 5.;
          float marque = (1. - smoothstep(.07, .07 + fe, 2.5 - v)) * step(fract(d / 12.), .34);
          c = mix(vec3(.007, .008, .012), vec3(.13, .14, .17), marque) * (vec3(.4, .5, 1.) + L * 9.);
          float F = pow(1. - normalize(oeil - vM).y, 5.);
          c += (L * .22 + vec3(.02, .02, .04)) * F;
        } else {
          float bloc = step(.985, abs(fract(d / 3.) - .5) * 2.) * exp(-vD * .02);
          c = vec3(.105, .100, .110) * (.8 + .25 * hash(vec3(floor(d / 3.), 1., 1.))) * (1. - .6 * bloc) * (vec3(.10, .12, .22) + L * .75);
          float h = abs(vM.y - .625);
          if (ae < ${(w + .1).toFixed(2)} && vM.y > .05) c += ((vE > 0. ? cyan : magenta) + o * 2.) * (1.9 * (1. - smoothstep(.022, .022 + fwidth(vM.y), h)) + .16 * exp(-h * 9.));
        }
        gl_FragColor = vec4(brumer(c, vD * (1. - .4 * T)), 1.);
      }`,
  });
}

/** Mur antibruit : panneaux sombres, poteaux, et une impulsion lumineuse qui file avec la course. */
const materiauEcran = () => materiau({
  side: DoubleSide,
  vertexShader: 'varying vec3 vM; varying vec2 vS; varying float vD; void main() { vS = uv; vM = position; vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projectionMatrix * m; }',
  fragmentShader: /* glsl */ `
    varying vec3 vM; varying vec2 vS; varying float vD;
    void main() {
      float d = vS.y, y = vM.y, net = exp(-vD * .018), p = abs(fract(d / 4.) - .5) * 4.;
      vec3 L = lumiere(vM.xz), c = vec3(.05, .056, .08) * (.75 + .4 * hash(vec3(floor(d / 4.), 3., 1.))) * (vec3(.22, .25, .5) + L * (1.4 - .22 * y));
      c *= .75 + .25 * step(.5, fract(y * 2.5)) * net;
      c = mix(c, vec3(.012, .014, .02), smoothstep(1.86, 1.9, p) * net);
      float h = abs(y - 3.45), onde1 = pow(.5 + .5 * cos((d - temps * 95.) / 13.), 12.);
      c += magenta * ((.55 + 1.6 * onde1) * (1. - smoothstep(.03, .03 + fwidth(y), h)) + .09 * (.4 + onde1) * exp(-h * 1.8));
      gl_FragColor = vec4(brumer(c, vD), 1.);
    }`,
});

/** Tours : trame de fenêtres, arêtes lumineuses et couronnement. De loin, la trame devient une teinte moyenne. */
const materiauTour = () => materiau({
  vertexShader: /* glsl */ `
    attribute vec4 gabarit; varying vec3 vP, vN, vNm; varying vec4 vG; varying float vD;
    void main() {
      vG = gabarit; vN = normal; vP = vec3(position.x * vG.x, position.y < 0. ? -9. : vG.y, position.z * vG.z);
      vec4 w = instanceMatrix * vec4(vP, 1.); vNm = mat3(instanceMatrix) * normal; w.y += hauteur(instanceMatrix[3].xz);
      vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vP, vN, vNm; varying vec4 vG; varying float vD;
    void main() {
      float flanc = step(.5, abs(vN.x)), x = flanc > .5 ? vP.z + vG.z * .5 : vP.x + vG.x * .5, l = flanc > .5 ? vG.z : vG.x, y = vP.y, s = vG.w;
      vec3 c = mix(vec3(.020, .024, .042), vec3(.036, .034, .050), hash(vec3(s, 1., 1.))) * (.7 + .5 * abs(vNm.x)) + ambre * .03 * exp(-max(y, 0.) * .07);
      if (vN.y < .5) {
        vec2 q = vec2(x / 3.2, y / 3.4), k = floor(q), f = abs(fract(q) - .5), px = fwidth(q);
        float loin = smoothstep(.25, .7, max(px.x, px.y)), etage = hash(vec3(k.y, s, 3.)), r = hash(vec3(k, s + flanc * 7.)), plein = step(.93, etage);
        float allume = max(step(.80 - .12 * hash(vec3(s, 4., 4.)), r), plein * step(.12, r));
        vec3 t = mix(mix(ambre, vec3(1., .80, .55), hash(vec3(k, s + 2.))), vec3(.55, .78, 1.), step(.72, hash(vec3(s, floor(k.y / 5.), 9.))));
        float fen = step(f.x, .36) * step(f.y, .30);
        c = mix(c * (1. + .4 * fen), t * (.35 + .75 * hash(vec3(k, s + 5.))), allume * fen * (1. - loin));
        c += t * .085 * loin;
        // Arêtes et couronnement
        vec3 neon = hash(vec3(s, 8., 8.)) > .5 ? cyan : magenta;
        float arete = step(.70, hash(vec3(s, 6., 6.))), bord = min(x, l - x);
        c += neon * arete * (1. - smoothstep(.16, .16 + fwidth(x) * 1.5, bord)) * 1.1;
        c += mix(ambre, neon, .6) * step(.45, hash(vec3(s, 7., 7.))) * (1. - smoothstep(.35, .35 + fwidth(y) * 1.5, abs(vG.y - 1. - y))) * 1.5;
      }
      gl_FragColor = vec4(brumer(c, vD * .62), 1.);
    }`,
});

/** Textes des panneaux, tous inventés. Quatre colonnes, quatre lignes de cases 2:1. */
const PANNEAUX: { t: string[]; g: 'voie' | 'led' | 'pub'; c?: [string, string] }[] = [
  { t: ['PORTE DES BRUMES', '600 m  ↑'], g: 'voie' }, { t: ['RIVE NORD', 'Toutes directions  ↑'], g: 'voie' },
  { t: ['PORTE DU MIRAGE', 'Sortie 7  ↗'], g: 'voie' }, { t: ['LES LANTERNES', 'Sortie 9  ↗'], g: 'voie' },
  { t: ['NUIT CLAIRE', 'TRAFIC FLUIDE'], g: 'led' }, { t: ['VIRAGE SERRÉ', 'DANS 300 m'], g: 'led' },
  { t: ['SUIVEZ, ASPIREZ', 'DOUBLEZ'], g: 'led' }, { t: ['ÉCHO DEVANT', 'RESTEZ DANS SON SILLAGE'], g: 'led' },
  { t: ['TUNNEL', 'DES ÉCHOS'], g: 'led' }, { t: ['TUNNEL', 'BLEU NUIT'], g: 'led' },
  { t: ['VOLTIGE', 'Des semelles qui décollent'], g: 'pub', c: ['#ff2a9d', '#3a0a5a'] }, { t: ['Luciole', 'La radio de la nuit'], g: 'pub', c: ['#19e3ff', '#062a5c'] },
  { t: ['KORALINE', 'Le soda qui pétille'], g: 'pub', c: ['#ff7a2e', '#5a0a2c'] }, { t: ['Ciné Comète', 'Séance de minuit'], g: 'pub', c: ['#ffa04a', '#23105a'] },
  { t: ['BONNE NUIT', 'La ville veille'], g: 'pub', c: ['#8fb4ff', '#101c58'] }, { t: ['TURBULE', 'L’eau vive'], g: 'pub', c: ['#3dff7a', '#04383c'] },
];
function atlasPanneaux(anisotropie: number) {
  const c = document.createElement('canvas'), L = 512, H = 256;
  c.width = L * 4; c.height = H * 4;
  const x = c.getContext('2d')!;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const ecrire = (t: string, taille: number, style: string, cx: number, cy: number, large = L - 56) => {
    let k = taille;
    do x.font = `${style} ${k}px Bahnschrift, Arial Narrow, sans-serif`; while (x.measureText(t).width > large && (k -= 2) > 10);
    x.fillText(t, cx, cy);
  };
  PANNEAUX.forEach(({ t, g, c: teintes }, i) => {
    const x0 = (i % 4) * L, y0 = Math.floor(i / 4) * H, cx = x0 + L / 2;
    x.save();
    x.beginPath(); x.rect(x0, y0, L, H); x.clip();
    if (g === 'voie') {
      x.fillStyle = '#0a2f8f'; x.fillRect(x0, y0, L, H);
      x.strokeStyle = x.fillStyle = '#e8f0ff'; x.lineWidth = 7; x.strokeRect(x0 + 13, y0 + 13, L - 26, H - 26);
      ecrire(t[0], 64, '700', cx, y0 + 98); ecrire(t[1], 48, '400', cx, y0 + 172);
    } else if (g === 'led') {
      x.fillStyle = '#05060a'; x.fillRect(x0, y0, L, H);
      x.fillStyle = '#ffab3a'; ecrire(t[0], 82, '700', cx, y0 + 86); ecrire(t[1], 70, '700', cx, y0 + 176);
      // Trame de diodes
      x.fillStyle = '#05060a';
      for (let k = 0; k < L; k += 5) x.fillRect(x0 + k, y0, 1.4, H);
      for (let k = 0; k < H; k += 5) x.fillRect(x0, y0 + k, L, 1.4);
    } else {
      const d = x.createLinearGradient(x0, y0, x0 + L, y0 + H);
      d.addColorStop(0, teintes![1]); d.addColorStop(1, teintes![0]);
      x.fillStyle = d; x.fillRect(x0, y0, L, H);
      x.globalAlpha = .22; x.fillStyle = '#ffffff';
      for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(x0 + L * (.72 + .05 * k), y0 + H * (.42 + .1 * (i % 3)), 38 + k * 34, 0, 7); x.arc(x0 + L * (.72 + .05 * k), y0 + H * (.42 + .1 * (i % 3)), 32 + k * 34, 0, 7, true); x.fill(); }
      x.globalAlpha = 1; x.fillStyle = '#ffffff';
      ecrire(t[0], 104, 'italic 700', cx, y0 + 104); ecrire(t[1], 42, '400', cx, y0 + 194);
    }
    x.restore();
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = anisotropie; t.minFilter = LinearMipmapLinearFilter;
  return t;
}
/** Panneau lumineux, face à +Z. */
function panneau(i: number, l: number, h: number) {
  const g = new PlaneGeometry(l, h), uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + .004 + uv.getX(k) * .992) / 4, 1 - (Math.floor(i / 4) + .996 - uv.getY(k) * .992) / 4);
  const type = PANNEAUX[i].g;
  g.setAttribute('force', new Float32BufferAttribute(new Float32Array(uv.count).fill(type === 'voie' ? .55 : type === 'led' ? 1.5 : 1.0), 1));
  return g;
}

/** Immeubles bas le long de la voie ; les tours viennent à part. */
export function immeublesRapides(piste: Piste): Immeuble[] {
  const r = hasard(31), p = new Vector3(), liste: Immeuble[] = [], w = piste.demiLargeur;
  for (const cote of [1, -1]) for (let d = 0; d < piste.longueur; d += 29) {
    const h = 15 + Math.floor(r() * 4) * 3.15, graine = r() * 90, e = cote * (w + (cote > 0 ? 38 : 25) + r() * 10), garde = r() < .74, l = 22 + r() * 8;
    if (!garde) continue;
    piste.point(d, e, p);
    const t = piste.reperer(p.x, p.z), dist = Math.hypot(p.x - piste.x[t.indice], p.z - piste.z[t.indice]);
    if (dist < w + (t.ecart > 0 ? 34 : 22) || liste.some((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < 27)) continue;
    const i = Math.floor(d / piste.pas) % piste.n;
    liste.push({ p: p.clone(), cap: Math.atan2(piste.tx[i], piste.tz[i]), g: [14, h, l, graine], cote, rue: false });
  }
  return liste;
}

export function creerPeripherique(piste: Piste, anisotropie: number, points: Points, sources: Source[], lampes: Vector3[], immeubles: Immeuble[]) {
  const groupe = new Group(), semis: Semis[] = [], objet = materiauObjet(), droit = materiauObjet({ droit: true }), w = piste.demiLargeur, r = hasard(17);
  const { tunnels, ponts } = piste.definition.rapide!, L = piste.longueur, q = new Quaternion(), p = new Vector3();
  const cap = (d: number) => { const i = Math.floor(((d % L) + L) % L / piste.pas) % piste.n; return Math.atan2(piste.tx[i], piste.tz[i]); };
  const dedans = (d: number, marge = 0) => tunnels.some(([a, b]) => d > a - marge && d < b + marge);
  const presPont = (d: number, m: number) => ponts.some((k) => Math.abs(k.d - d) < m);
  const ajouter = (geo: BufferGeometry, mat: ConstructorParameters<typeof Mesh>[1], ordre = 0) => { const m = new Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = ordre; groupe.add(m); return m; };
  /** Pose une pièce, dessinée face à la course (X à gauche, Z vers l'avant), à la distance d. */
  const poser = (g: BufferGeometry, d: number, e = 0, y = 0, tourne = 0) => { piste.point(d, e, p); return g.rotateY(cap(d) + tourne).translate(p.x, y, p.z); };
  const a0 = w + EN_FACE.debut, a1 = a0 + EN_FACE.largeur, centreB = (a0 + a1) / 2, demiB = EN_FACE.largeur / 2 + .7;
  const profil = (g: number[][]) => g as [number, number][];

  // --- Bas-côtés et chaussée d'en face
  const bords = materiauBords(piste);
  ajouter(balayer(piste, profil([[w, 0], [w, .78], [w + .06, .84], [w + .40, .84], [w + .46, .78], [w + .46, .12], [a0 - .1, .12], [a0, .02], [a0 + 5, .02], [a0 + 10, .02], [a1, .02], [a1, .9], [a1 + .4, .9], [a1 + .4, -4]])), bords);
  ajouter(balayer(piste, profil([[-w, 0], [-w, .78], [-w - .06, .84], [-w - .40, .84], [-w - .46, .78], [-w - .46, .12], [-w - 3.4, .12], [-w - 3.4, -4]])), bords);

  // --- Tunnels : deux tubes, une coque, un portail à chaque bout
  const facades: BufferGeometry[] = [], textes: BufferGeometry[] = [];
  tunnels.forEach(([a, b], n) => {
    const tube = (c: number, k: number) => profil([[c - k, .3], [c - k, 5.05], [c - k + 1.5, 6.4], [c, 6.4], [c + k - 1.5, 6.4], [c + k, 5.05], [c + k, .3]]);
    ajouter(balayer(piste, tube(0, w + .5), 2, a, b), materiauTunnel(piste, 0, w + .5));
    ajouter(balayer(piste, tube(centreB, demiB), 4, a, b), materiauTunnel(piste, centreB, demiB));
    const coque = balayer(piste, profil([[-w - 4, -4], [-w - 4, 8.8], [a1 + 5, 8.8], [a1 + 5, -4]]), 6, a, b);
    coque.deleteAttribute('rail');
    coque.computeVertexNormals();
    facades.push(colorer(coque, 0x34363f));
    for (const [d, sens] of [[a, 1], [b, -1]] as const) {
      const f = new Shape(), trou = (c: number, k: number) => { const t = new Path(); [[c - k, -.2], [c + k, -.2], [c + k, 5.05], [c + k - 1.5, 6.4], [c - k + 1.5, 6.4], [c - k, 5.05]].forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y))); t.closePath(); f.holes.push(t); };
      f.moveTo(-w - 8, -4); f.lineTo(a1 + 9, -4); f.lineTo(a1 + 6, 9.6); f.lineTo(-w - 5, 9.6); f.closePath();
      trou(0, w + .5); trou(centreB, demiB);
      facades.push(poser(colorer(new ExtrudeGeometry(f, { depth: 1.6, bevelEnabled: false }).translate(0, 0, -.8), 0x5e5a5c), d));
      // Encadrement lumineux de l'entrée : on voit l'ouverture de loin
      const t = TEINTES[n], neon = new Color(n ? CYAN : AMBRE).getHex(), trait = (x0: number, y0: number, x1: number, y1: number) => {
        const l = Math.hypot(x1 - x0, y1 - y0);
        facades.push(poser(colorer(new BoxGeometry(l + .1, .16, .2).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, -.95 * sens), neon, 2.6), d));
      };
      const k = w + .7;
      trait(-k, .9, -k, 5.15); trait(-k, 5.15, -k + 1.6, 6.6); trait(-k + 1.6, 6.6, k - 1.6, 6.6); trait(k - 1.6, 6.6, k, 5.15); trait(k, 5.15, k, .9);
      if (sens > 0) textes.push(poser(panneau(8 + n, 5.4, 2.7).translate(0, 8.2, 0).rotateY(Math.PI).translate(0, 0, -1), d));
      for (const e of [-w * .7, 0, w * .7]) { piste.point(d - sens * 4, e, p); sources.push({ x: p.x, z: p.z, couleur: t, force: .8, hauteur: 6 }); }
    }
    for (let d = a + 6; d < b; d += PAS_RAMPES) for (const e of [0, centreB]) {
      piste.point(d, e, p);
      sources.push({ x: p.x, z: p.z, couleur: TEINTES[n], force: e ? .6 : 1.0, hauteur: 6 });
      // Ces lumières glissent sur la carrosserie
      if (!e) lampes.push(new Vector3(p.x, 6.2, p.z));
    }
  });

  // --- Mâts au milieu, une lampe par chaussée
  const mats: Matrix4[] = [], n = Math.round(L / 38);
  for (let i = 0; i < n; i++) {
    const d = (i / n) * L;
    if (dedans(d, 7) || presPont(d, 9)) continue;
    piste.point(d, w + 1.5, p);
    mats.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap(d)), UN));
    for (const s of [-1, 1]) {
      const l = piste.point(d, w + 1.5 + s * 4.6).setY(10.1).clone();
      points.push({ p: l, c: AMBRE, t: 1.15, reflet: s < 0 });
      sources.push({ x: l.x, z: l.z, couleur: AMBRE, force: s < 0 ? 1.2 : .9, hauteur: 9 });
      if (s < 0) lampes.push(l);
    }
  }
  const mat = [colorer(new CylinderGeometry(.09, .16, 9.8, 8).translate(0, 4.9, 0), ACIER)];
  for (const s of [1, -1]) mat.push(
    colorer(new CylinderGeometry(.045, .06, 4.1, 6).rotateZ(s * (Math.PI / 2 - .13)).translate(s * -2, 10, 0), ACIER),
    colorer(new BoxGeometry(1.2, .09, .34).translate(s * 4.4, 10.24, 0), ACIER), colorer(new BoxGeometry(1.05, .04, .26).translate(s * 4.4, 10.18, 0), CONFIG.palette.ambre, 7));
  semis.push(new Semis(mergeGeometries(mat)!, objet, mats, { rayon: 6, portee: 460 }));

  // --- Mâts simples à droite, en quinconce, et balises de parapet : ce qui défile tout près donne la vitesse
  const simples: Matrix4[] = [], balises: Matrix4[] = [];
  for (let i = 0; i < n; i++) {
    const d = ((i + .5) / n) * L;
    if (dedans(d, 7) || presPont(d, 9)) continue;
    piste.point(d, -w - .9, p);
    simples.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap(d)), UN));
    const l = piste.point(d, -w + 2.6).setY(8.6).clone();
    lampes.push(l);
    points.push({ p: l, c: AMBRE, t: 1, reflet: true });
    sources.push({ x: l.x, z: l.z, couleur: AMBRE, force: 1.1, hauteur: 8 });
  }
  semis.push(new Semis(mergeGeometries([
    colorer(new CylinderGeometry(.07, .13, 8.5, 8).translate(0, 4.25, 0), ACIER), colorer(new CylinderGeometry(.04, .05, 3.3, 6).rotateZ(-(Math.PI / 2 - .1)).translate(1.6, 8.6, 0), ACIER),
    colorer(new BoxGeometry(1.1, .09, .32).translate(3.4, 8.78, 0), ACIER), colorer(new BoxGeometry(.95, .04, .24).translate(3.4, 8.72, 0), CONFIG.palette.ambre, 7),
  ])!, objet, simples, { rayon: 5, portee: 420 }));
  for (let d = 0; d < L; d += 12) for (const s of [1, -1]) { piste.point(d, s * (w + .23), p); balises.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap(d) + (s < 0 ? Math.PI : 0)), UN)); }
  semis.push(new Semis(mergeGeometries([colorer(new BoxGeometry(.07, .5, .12).translate(0, 1.08, 0), 0x3a4252), colorer(new BoxGeometry(.09, .16, .14).translate(0, 1.24, 0), 0xffd2a0, 2.6)])!, objet, balises, { rayon: 1, portee: 230 }));

  // --- Murs antibruit, par tronçons, seulement à droite
  const ecran = materiauEcran(), pans: BufferGeometry[] = [];
  for (const [a, b] of [[300, 606], [1010, 1130], [1330, 1480], [1840, 1882], [2110, 2290], [2560, 2700]]) pans.push(balayer(piste, profil([[-w - 1.6, .1], [-w - 1.6, 3.5]]), 4, a, b));
  ajouter(mergeGeometries(pans)!, ecran);

  // --- Portiques et panneaux de direction
  const portiques: Matrix4[] = [];
  const portique = (d: number, ...textesPortique: [number, number][]) => {
    piste.point(d, 0, p);
    portiques.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, cap(d)), UN));
    for (const [i, e] of textesPortique) textes.push(poser(panneau(i, 6, 3).translate(0, 8.2, 0).rotateY(Math.PI).translate(e, 0, -.55), d));
    piste.point(d, 0, p); sources.push({ x: p.x, z: p.z, couleur: BLANC, force: .28, hauteur: 6 });
  };
  portique(150, [0, 4.6], [1, -4.6]); portique(430, [6, 0]); portique(1120, [2, -4.6], [4, 4.6]); portique(1290, [5, 0]);
  portique(1640, [7, 0]); portique(2170, [3, -4.6], [1, 4.6]); portique(2330, [5, 0]); portique(2770, [6, 0]);
  const treillis: BufferGeometry[] = [];
  for (const x of [-w - 1, w + 1.2]) treillis.push(colorer(new BoxGeometry(.4, 9.6, .4).translate(x, 4.8, 0), ACIER));
  for (const y of [6.9, 9.5]) for (const z of [-.35, .35]) treillis.push(colorer(new BoxGeometry(w * 2 + 2.6, .16, .16).translate(.1, y, z), 0x3a4252));
  for (let i = 0; i < 14; i++) treillis.push(colorer(new BoxGeometry(.09, 3.1, .09).rotateZ(i % 2 ? .55 : -.55).translate(-w + .8 + i * 1.55, 8.2, .35), 0x3a4252));
  treillis.push(colorer(new BoxGeometry(w * 2 + 2.6, .05, .07).translate(.1, 6.78, -.4), CONFIG.palette.cyan, 1.6));
  semis.push(new Semis(mergeGeometries(treillis)!, objet, portiques, { rayon: 14, portee: 420 }));

  // --- Grands panneaux publicitaires sur mât, à droite, tournés vers la route
  const mats2: BufferGeometry[] = [];
  [[60, 10], [390, 11], [585, 14], [1050, 12], [1200, 13], [1420, 15], [1700, 10], [1860, 14], [2240, 11], [2480, 12], [2660, 13]].forEach(([d, i]) => {
    const e = -w - 11, c = PANNEAUX[i].c![0], tourne = .30;
    mats2.push(poser(colorer(new CylinderGeometry(.35, .5, 13, 10).translate(0, 3, .5), ACIER), d, e), poser(colorer(new BoxGeometry(13.6, 7.1, .5).translate(0, 11.5, .32).rotateY(-tourne), 0x10131c), d, e));
    textes.push(poser(panneau(i, 13, 6.5).rotateY(Math.PI).translate(0, 11.5, 0).rotateY(-tourne), d, e));
    piste.point(d - 5, -w + 1, p); sources.push({ x: p.x, z: p.z, couleur: new Color(c), force: .55, hauteur: 7 });
    points.push({ p: piste.point(d - 1, e).setY(11.5).clone(), c: new Color(c), t: 3.4, reflet: false });
  });
  ajouter(mergeGeometries(mats2)!, objet);

  // --- Ponts, pile au milieu ; le premier porte le métro
  const rames: { m: Mesh; origine: Vector3; axe: Vector3; h: number; t: number }[] = [];
  for (const { d, metro } of ponts) {
    const b: BufferGeometry[] = [], l = 230, bas = 7.4, large = metro ? 8 : 12, boite = (x: number, y: number, z: number, u: number, v: number, t: number, c: number, e = 0) => b.push(colorer(new BoxGeometry(x, y, z).translate(u, v, t), c, e));
    boite(l, 1.3, large, 10, bas + .65, 0, BETON); boite(l, .5, large - 3, 10, bas - .2, 0, 0x50525c);
    for (const s of [1, -1]) {
      boite(l, .9, .25, 10, bas + 1.7, s * (large / 2 - .1), metro ? 0x3a4a48 : BETON);
      boite(l, .07, .06, 10, bas + .12, s * (large / 2 + .03), s < 0 ? (metro ? CONFIG.palette.cyan : CONFIG.palette.ambre) : CONFIG.palette.magenta, 2.4);
      // Projecteurs sous le tablier
      for (const x of [-5, 5]) boite(1.4, .08, .3, x, bas - .48, s * (large / 2 - 2), CONFIG.palette.ambre, 5);
    }
    for (const x of [-w - 5, w + 1.3, a1 + 3, a1 + 32, a1 + 62, -w - 36, -w - 66]) { boite(1.1, bas + 9, large - 4.5, x, (bas - 9) / 2, 0, BETON); boite(2.4, .8, large - 2.5, x, bas - .75, 0, BETON); }
    if (metro) for (let x = -100; x < 120; x += 11) { boite(.14, 4.4, .14, x, bas + 3.6, large / 2 - .5, ACIER); boite(.1, .1, large - 1, x, bas + 5.8, 0, ACIER); }
    const m = ajouter(mergeGeometries(b)!, droit);
    m.position.copy(piste.point(d, 0)); m.rotation.y = cap(d);
    for (const e of [-w * .6, w * .6, centreB]) { piste.point(d, e, p); sources.push({ x: p.x, z: p.z, couleur: AMBRE, force: .8, hauteur: 6 }); }
    if (metro) {
      const v: BufferGeometry[] = [];
      for (let k = 0; k < 4; k++) {
        const x = (k - 1.5) * 15.4;
        v.push(colorer(new BoxGeometry(14.8, 2.9, 2.7).translate(x, 1.75, 0), 0x2c6a5c), colorer(new BoxGeometry(14.4, .22, 2.3).translate(x, 3.3, 0), 0x1c2830), colorer(new BoxGeometry(14.82, .12, 2.74).translate(x, .95, 0), 0xdce8e0, .25));
        for (let i = 0; i < 6; i++) v.push(colorer(new BoxGeometry(1.75, 1.05, 2.76).translate(x - 6 + i * 2.4, 2.1, 0), 0xffd9a0, 1.5));
      }
      for (const s of [1, -1]) v.push(colorer(new BoxGeometry(.1, .3, 1.9).translate(s * 30.55, 1.1, 0), 0xe8f0ff, 5));
      const rame = ajouter(mergeGeometries(v)!, droit), c = cap(d);
      rame.rotation.y = c;
      rames.push({ m: rame, origine: m.position.clone(), axe: new Vector3(Math.cos(c), 0, -Math.sin(c)), h: bas + 1.35, t: 0 });
    }
  }

  // --- Bretelles : elles quittent la voie à droite et montent vers les ponts
  const bretelle = (d0: number, d1: number, e0: number, e1: number, y0: number, y1: number) => {
    const N = 40, prof = [[-3.6, -5], [-3.6, .9], [-3.3, .9], [-3.3, 0], [3.3, 0], [3.3, .9], [3.6, .9], [3.6, -5]], pos: number[] = [], idx: number[] = [], M = prof.length;
    for (let i = 0; i <= N; i++) {
      const t = i / N, s = t * t * (3 - 2 * t), y = y0 + (y1 - y0) * s;
      for (const [u, h] of prof) { piste.point(d0 + (d1 - d0) * t, e0 + (e1 - e0) * s + u, p); pos.push(p.x, h < -1 ? Math.max(y - 1.5, -4) : y + h, p.z); }
      if (i) for (let k = 0; k < M - 1; k++) { const a = (i - 1) * M + k, c = i * M + k; idx.push(a, c, a + 1, a + 1, c, c + 1, a, a + 1, c, a + 1, c + 1, c); }
      if (i && i < N && i % 6 === 0 && y > 2.5) {
        const e = e0 + (e1 - e0) * s, d = d0 + (d1 - d0) * t;
        facades.push(poser(colorer(new CylinderGeometry(.7, .7, y + 6, 10).translate(0, (y - 1.2) / 2 - 3, 0), BETON), d, e));
      }
      if (i % 5 === 2) for (const u of [3.62, -3.62]) { const v = piste.point(d0 + (d1 - d0) * t, e0 + (e1 - e0) * s + u).setY(y + .7).clone(); points.push({ p: v, c: u > 0 ? AMBRE : MAGENTA, t: .34, reflet: false }); }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    facades.push(colorer(g, 0x5a5c68));
  };
  bretelle(1135, 1229, -w - 7.6, -w - 15, 0, 7.4); bretelle(1241, 1325, -w - 15, -w - 7.6, 7.4, 0);
  bretelle(1655, 1739, -w - 7.6, -w - 15, 0, 7.4);

  ajouter(mergeGeometries(facades)!, objet);
  ajouter(mergeGeometries(textes)!, materiau({
    uniforms: { t: { value: atlasPanneaux(anisotropie) } },
    vertexShader: 'attribute float force; varying vec2 q; varying float vD, vF; void main() { q = uv; vF = force; vec4 m = viewMatrix * monter(vec4(position, 1.)); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `varying vec2 q; varying float vD, vF; uniform sampler2D t;
      void main() {
        vec3 c = texture2D(t, q).rgb * vF;
        // Un reflet balaie les publicités
        if (vF > .9 && vF < 1.1) c *= 1. + .5 * pow(.5 + .5 * cos((q.x * 4. + q.y * 2. - temps * .55) * 6.28318), 24.);
        gl_FragColor = vec4(brumer(c, vD * .5), 1.);
      }`,
  }));

  // --- Tours éclairées au loin
  const tours: { m: Matrix4; g: number[] }[] = [];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < piste.n; i++) { x0 = Math.min(x0, piste.x[i]); x1 = Math.max(x1, piste.x[i]); z0 = Math.min(z0, piste.z[i]); z1 = Math.max(z1, piste.z[i]); }
  const poses: Vector3[] = [];
  for (let k = 0; k < 900 && tours.length < 125; k++) {
    p.set(x0 - 230 + r() * (x1 - x0 + 460), 0, z0 - 230 + r() * (z1 - z0 + 460));
    const h = 32 + r() ** 2 * 85, l = 15 + r() * 14, m = 15 + r() * 12, t = piste.reperer(p.x, p.z), dist = Math.hypot(p.x - piste.x[t.indice], p.z - piste.z[t.indice]);
    if (dist < w + 48 || poses.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < 38) || immeubles.some((v) => Math.hypot(v.p.x - p.x, v.p.z - p.z) < 27)) continue;
    poses.push(p.clone());
    tours.push({ m: new Matrix4().compose(p, q.setFromAxisAngle(Y, r() * 1.57), UN), g: [l, h, m, r() * 90] });
    if (h > 62) points.push({ p: new Vector3(p.x, h + 1.5, p.z), c: ROUGE, t: 1.5, reflet: false });
  }
  semis.push(new Semis(new BoxGeometry(1, 1, 1), materiauTour(), tours.map((t) => t.m), { rayon: 24, attribut: { nom: 'gabarit', taille: 4, valeurs: tours.flatMap((t) => t.g) } }));

  // --- Circulation, sur la chaussée d'en face et seulement là
  const trafic = new Circulation(piste);
  groupe.add(trafic.groupe);

  return {
    groupe, semis,
    animer: (dt: number) => {
      trafic.animer(dt);
      for (const k of rames) {
        k.t = (k.t + dt * 17) % 420;
        k.m.position.copy(k.origine).addScaledVector(k.axe, 210 - k.t);
        k.m.visible = k.t > 95 && k.t < 325;
        // La rame reste à la hauteur du pont, quel que soit le terrain dessous
        k.m.position.y = k.h + SOL.hauteur(k.origine.x, k.origine.z) - SOL.hauteur(k.m.position.x, k.m.position.z);
      }
    },
  };
}

/** Voitures d'en face : elles roulent en sens inverse, derrière le terre-plein. */
export class Circulation {
  readonly groupe = new Group();
  readonly autos: { d: number; e: number; v: number }[] = [];
  private readonly caisses: InstancedMesh;
  private readonly lueurs: InstancedMesh;
  private readonly reflets: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly t = new Vector3();
  private readonly taille = new Vector3();

  constructor(private readonly piste: Piste) {
    const r = hasard(88), n = Math.round(piste.longueur / 52), teintes = [0x8c96aa, 0x2c3550, 0x5a2438, 0x1c4654, 0xb0aca4, 0x23252e, 0x6a5a44].map((c) => new Color(c));
    for (let i = 0; i < n; i++) {
      const file = Math.floor(r() * 3);
      // Une vitesse par file : personne ne se rattrape
      this.autos.push({ d: (i + r() * .7) * piste.longueur / n, e: piste.demiLargeur + EN_FACE.debut + 2.5 + file * 5, v: 34 - file * 4 });
    }
    const phares = [0, 1].map((k) => colorer(new SphereGeometry(.13, 6, 5).scale(1.2, .8, .5).translate(k ? .6 : -.6, .72, 1.9), 0xe8f0ff, 6));
    this.caisses = new InstancedMesh(mergeGeometries([citadine(true), ...phares])!, materiauObjet(), n);
    this.autos.forEach((_, i) => this.caisses.setColorAt(i, teintes[Math.floor(r() * teintes.length)]));
    const vides: Points = this.autos.map(() => ({ p: new Vector3(), c: BLANC.clone(), t: 1, reflet: true }));
    this.lueurs = halos(vides, 4.2, .75, false);
    this.reflets = halos(vides, 3.2, .6, true);
    this.caisses.frustumCulled = false;
    this.groupe.add(this.caisses, this.lueurs, this.reflets);
    this.animer(0);
  }

  animer(dt: number) {
    const { piste, m, p, q, t } = this, L = piste.longueur;
    this.autos.forEach((a, i) => {
      a.d = (a.d - a.v * dt + L) % L;
      piste.point(a.d, a.e, p);
      const k = Math.floor(a.d / piste.pas) % piste.n, cap = Math.atan2(-piste.tx[k], -piste.tz[k]), s = Math.sin(cap), c = Math.cos(cap);
      this.caisses.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(Y, cap), UN));
      const x = p.x + s * 2.1, z = p.z + c * 2.1;
      this.lueurs.setMatrixAt(i, m.compose(t.set(x, .75, z), q.identity(), UN));
      // Pas de reflet en tunnel : il passerait devant le mur
      const r = .55 * (1 - piste.tunnel(a.d));
      this.reflets.setMatrixAt(i, m.compose(t.set(x, -.75, z), q, this.taille.setScalar(Math.max(r, 1e-3))));
    });
    for (const x of [this.caisses, this.lueurs, this.reflets]) x.instanceMatrix.needsUpdate = true;
  }
}
