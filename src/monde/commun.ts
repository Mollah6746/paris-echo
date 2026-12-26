import { Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform, type ShaderMaterialParameters, type Texture } from 'three';
import { CONFIG } from '../config';
import type { Piste } from './piste';

const P = CONFIG.palette;

/** Uniformes partagés par tous les décors : une seule mise à jour par image. */
export const COMMUN = {
  temps: { value: 0 },
  carteLumiere: { value: null as Texture | null },
  carteZone: { value: new Vector4(0, 0, 1, 1) },
  brume: { value: new Color(P.brume) },
  densite: { value: CONFIG.ambiance.densiteBrume },
  ambre: { value: new Color(P.ambre) },
  cyan: { value: new Color(P.cyan) },
  magenta: { value: new Color(P.magenta) },
  auto: { value: new Vector3() },
  /** Intensité des feux arrière et des flammes, pour leur reflet au sol. */
  poupe: { value: new Vector2(1, 0) },
  /** Onde de couleur à la naissance d'un écho : centre x, z, rayon, force. */
  onde: { value: new Vector4() },
  ondeCouleur: { value: new Color() },
  autoCap: { value: new Vector2(0, 1) },
  lampes: { value: Array.from({ length: CONFIG.ambiance.lampesReflechies }, () => new Vector4()) },
} satisfies Record<string, IUniform>;

export const GLSL_COMMUN = /* glsl */ `
  uniform sampler2D carteLumiere; uniform vec4 carteZone;
  uniform vec3 brume, ambre, cyan, magenta; uniform float densite, temps; uniform vec4 onde; uniform vec3 ondeCouleur;
  /** Lumière reçue au sol, précalculée au chargement. */
  vec3 lumiere(vec2 xz) { return texture2D(carteLumiere, (xz - carteZone.xy) / carteZone.zw).rgb; }
  vec3 brumer(vec3 c, float d) { return mix(brume, c, exp(-d * d * densite * densite * .7)); }
  /** Front lumineux qui court sur le sol, suivi d'une traîne d'anneaux. */
  vec3 ondeSol(vec2 xz) {
    if (onde.w <= 0.) return vec3(0.);
    float d = distance(xz, onde.xy) - onde.z;
    float front = exp(-d * d * .30), traine = d < 0. ? exp(d * .045) : 0.;
    return ondeCouleur * onde.w * (front * 1.9 + traine * (.16 + .55 * pow(.5 + .5 * cos(d * 1.25), 14.)));
  }
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
`;

export function materiau(p: ShaderMaterialParameters) {
  return new ShaderMaterial({
    ...p,
    uniforms: { ...COMMUN, ...p.uniforms },
    vertexShader: GLSL_COMMUN + p.vertexShader,
    fragmentShader: GLSL_COMMUN + p.fragmentShader,
  });
}

/**
 * Matériau des objets instanciés : couleur par sommet, éclairage lu dans la carte.
 * Attribut `emis` : part de lumière propre (vitres, feux), insensible à la teinte d'instance.
 */
export const materiauObjet = (options: { feuillage?: Texture } = {}) => (options.feuillage ? creerObjet(options) : (objetSimple ??= creerObjet({})));
/** Partagé par tous les objets sans texture : la carte graphique ne change pas de réglages entre eux. */
let objetSimple: ShaderMaterial | undefined;
const creerObjet = (options: { feuillage?: Texture }) => materiau({
  uniforms: options.feuillage ? { feuilles: { value: options.feuillage } } : {},
  side: options.feuillage ? 2 : 0,
  vertexShader: /* glsl */ `
    attribute vec3 color; attribute float emis;
    varying vec3 vC; varying float vD; varying vec2 vQ;
    void main() {
      mat4 mm = modelMatrix;
      vec3 teinte = vec3(1.);
      #ifdef USE_INSTANCING
        mm = mm * instanceMatrix;
      #endif
      #ifdef USE_INSTANCING_COLOR
        teinte = instanceColor;
      #endif
      vec4 w = mm * vec4(position, 1.);
      vec3 n = normalize(mat3(mm) * normal), v = normalize(cameraPosition - w.xyz);
      vec3 L = lumiere(w.xz) * exp(-max(w.y - 2., 0.) * .10);
      vec3 l = vec3(.030, .040, .085) * (.6 + .4 * n.y) + L * (.42 + .30 * n.y + .22 * dot(n, vec3(.62, 0., .78)));
      // Liseré humide : la pluie fait briller les bords
      float bord = pow(1. - abs(dot(n, v)), 4.);
      vC = color * teinte * l * 2.1 + (L * .16 + vec3(.012, .018, .045)) * bord * ${options.feuillage ? '0.' : '1.'} + color * emis;
      vec4 m = viewMatrix * w; vD = -m.z; vQ = uv;
      gl_Position = projectionMatrix * m;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vC; varying float vD; varying vec2 vQ;
    ${options.feuillage ? 'uniform sampler2D feuilles;' : ''}
    void main() {
      vec3 c = vC;
      ${options.feuillage ? 'if (vQ.x >= 0.) { vec4 f = texture2D(feuilles, vQ); if (f.a < .42) discard; c *= f.rgb * 1.7; }' : ''}
      gl_FragColor = vec4(brumer(c, vD), 1.);
    }`,
});

export interface Source { x: number; z: number; couleur: Color; force: number; hauteur: number }

/** Additionne toutes les sources fixes dans une carte vue du dessus (environ 2 texels par mètre). */
export function calculerCarte(piste: Piste, sources: Source[]) {
  const marge = 45, n = 1024;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < piste.n; i++) {
    x0 = Math.min(x0, piste.x[i]); x1 = Math.max(x1, piste.x[i]);
    z0 = Math.min(z0, piste.z[i]); z1 = Math.max(z1, piste.z[i]);
  }
  x0 -= marge; z0 -= marge;
  const lx = x1 + marge - x0, lz = z1 + marge - z0;
  const somme = new Float32Array(n * n * 3);
  for (const s of sources) {
    const h2 = s.hauteur * s.hauteur, r = s.hauteur * 3.6;
    const iA = Math.max(1, Math.floor(((s.x - r - x0) / lx) * n)), iB = Math.min(n - 2, Math.ceil(((s.x + r - x0) / lx) * n));
    const jA = Math.max(1, Math.floor(((s.z - r - z0) / lz) * n)), jB = Math.min(n - 2, Math.ceil(((s.z + r - z0) / lz) * n));
    for (let j = jA; j <= jB; j++) for (let i = iA; i <= iB; i++) {
      const dx = x0 + ((i + .5) / n) * lx - s.x, dz = z0 + ((j + .5) / n) * lz - s.z, d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;
      const f = s.force * Math.pow(h2 / (h2 + d2), 1.5) * (1 - d2 / (r * r)), k = (j * n + i) * 3;
      somme[k] += s.couleur.r * f; somme[k + 1] += s.couleur.g * f; somme[k + 2] += s.couleur.b * f;
    }
  }
  const d = new Uint16Array(n * n * 4), un = DataUtils.toHalfFloat(1);
  for (let i = 0; i < n * n; i++) {
    for (let k = 0; k < 3; k++) if (somme[i * 3 + k]) d[i * 4 + k] = DataUtils.toHalfFloat(somme[i * 3 + k]);
    d[i * 4 + 3] = un;
  }
  const t = new DataTexture(d, n, n, RGBAFormat, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  COMMUN.carteLumiere.value = t;
  COMMUN.carteZone.value.set(x0, z0, lx, lz);
}
