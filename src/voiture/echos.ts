import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Euler, Group,
  InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, type ShaderMaterialParameters,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { amortir, borner, hasard, lisser } from '../coeur/maths';
import type { Echo } from '../course/echo';
import { poseVide } from '../course/trace';
import { SOL, materiau, poser } from '../monde/commun';
import type { Modele } from './modeles';
import { mailler } from './surface';

/** Rôle de chaque morceau de la carrosserie d'écho, lu par le shader. */
const CORPS = 0, VITRE = 1, PHARE = 2, FEU = 3, ROUE = 4, ROUE_AVANT = 5, FLAMME = 6;
const NOMBRE = CONFIG.echos.couleurs.length;
const PAS_SILLAGE = 0.04, SEGMENTS = 16;

/** Carrosserie allégée, d'un seul bloc : quatre échos se dessinent en un appel. */
function geometrieEcho(M: Modele): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const ajouter = (g: BufferGeometry, role: number) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const a of Object.keys(x.attributes)) if (a !== 'position' && a !== 'normal') x.deleteAttribute(a);
    x.setAttribute('role', new BufferAttribute(new Float32Array(x.attributes.position.count).fill(role), 1));
    parts.push(x);
  };
  const F = M.forme, R = F.roues, L = M.lumieresEcho();
  ajouter(mailler(F.surfaceFlanc, 1, F.nez, F.poupe, 6, 48, false), CORPS);
  ajouter(mailler(F.surfaceDessus, 3, F.nez, F.poupe, 9, 48, true), CORPS);
  ajouter(F.maillerPoupe(0, 1, 9), CORPS);
  ajouter(mailler(F.surfaceBulle, 3, F.bulle.avant, F.bulle.arriere, 8, 24, true), VITRE);
  for (const g of M.corpsEcho()) ajouter(g, CORPS);
  for (const g of L.phares) ajouter(g, PHARE);
  for (const [x, y] of M.sorties.points) ajouter(new CylinderGeometry(.02, .11, 1.9, 10, 1, true).translate(0, .95, 0).rotateX(-Math.PI / 2).translate(x, y, M.sorties.z - .06), FLAMME);
  for (const s of [1, -1]) for (const [x, z, r, l, role] of [[R.xAvant, R.zAvant, R.rayonAvant, R.largeurAvant, ROUE_AVANT], [R.xArriere, R.zArriere, R.rayonArriere, R.largeurArriere, ROUE]])
    ajouter(new CylinderGeometry(r, r, l, 20).rotateZ(Math.PI / 2).translate(x * s, r, z), role);
  for (const g of L.feux) ajouter(g, FEU);
  const g = mergeGeometries(parts);
  if (!g) throw new Error('Fusion de la carrosserie d’écho impossible');
  return g;
}

/** Cotes de la voiture en course, partagées par tous les calques : roue avant (x, z) et sortie des flammes. */
const COTES = { roueAvant: { value: new Vector2() }, sortie: { value: 0 } };

/** forme : 0 = particules, 1 = complet. solide : 0 = traversable. */
const SOMMET_CORPS = /* glsl */ `
  attribute float role; attribute vec4 etat; attribute vec4 teinte; uniform vec2 roueAvant; uniform float sortie;
  varying vec3 vC, vN, vV, vL; varying vec4 vEtat; varying float vRole, vD, vA;
  void main() {
    vec3 p = position, n = normal;
    if (role > 4.5 && role < 5.5) {
      vec2 c = vec2(sign(p.x) * roueAvant.x, roueAvant.y); float s = sin(etat.w), k = cos(etat.w);
      p.xz = c + mat2(k, -s, s, k) * (p.xz - c); n.xz = mat2(k, -s, s, k) * n.xz;
    }
    if (role > 5.5) p.z = sortie + (p.z - sortie) * etat.z * (1. + .18 * sin(temps * 83. + p.x * 40.));
    vec4 w = instanceMatrix * vec4(p, 1.);
    vN = mat3(instanceMatrix) * n; vV = cameraPosition - w.xyz; vL = p;
    vC = teinte.rgb; vA = teinte.a; vEtat = etat; vRole = role;
    vec4 m = viewMatrix * w; vD = -m.z;
    gl_Position = projectionMatrix * m;
    #ifdef REFLET
      gl_Position = enSurface(gl_Position, vec3(w.x, w.y - hauteur(w.xz), w.z));
    #endif
  }`;
const GLSL_MATIERE = /* glsl */ `
  varying vec3 vC, vN, vV, vL; varying vec4 vEtat; varying float vRole, vD, vA; uniform float sortie;
  /** Au-delà de 1, etat.y porte la mise en valeur « bonne distance ». */
  #define SOLIDE min(vEtat.y, 1.)
  #define PROCHE max(vEtat.y - 1., 0.)
  /** Bord de matière en formation : la carrosserie se condense à partir de grains. */
  float formation() {
    if (vEtat.x >= 1.) return 9.;
    float g = hash(floor(vL * 26.)) * .75 + .25 * (vL.z + 2.3) / 4.6;
    return vEtat.x * 1.05 - g;
  }`;

const corps = (p: ShaderMaterialParameters) => materiau({ transparent: true, side: DoubleSide, vertexShader: SOMMET_CORPS, uniforms: COTES, ...p });

/** Première passe : profondeur seule, pour ne voir que la peau et non l'intérieur emmêlé. */
const matProfondeur = () => corps({
  colorWrite: false,
  fragmentShader: `${GLSL_MATIERE} void main() { if (formation() < 0. || vRole > 5.5 || vA < .02) discard; gl_FragColor = vec4(0.); }`,
});

const matCorps = () => corps({
  depthWrite: false, premultipliedAlpha: true,
  fragmentShader: /* glsl */ `${GLSL_MATIERE}
    void main() {
      float f = formation();
      if (f < 0. || vA < .02) discard;
      vec3 V = normalize(vV); float nv = abs(dot(normalize(vN), V)), bord = pow(1. - nv, 2.);
      vec3 clair = mix(vC, vec3(1.), .55), c; float a;
      if (vRole > 5.5) { c = mix(clair * 2.6, vC * 1.5, clamp((sortie - vL.z) / 1.7, 0., 1.)) * nv * nv * step(.03, vEtat.z); a = 0.; }
      else if (vRole > 3.5) { c = vC * (.05 + .55 * bord); a = .72; }
      else if (vRole > 2.5) { c = clair * 2.6; a = 1.; }
      else if (vRole > 1.5) { c = mix(vC, vec3(1.), .75) * 3.; a = 1.; }
      else {
        // Lame de lumière qui remonte la carrosserie, plus de fines strates
        float onde = pow(.5 + .5 * sin(vL.z * 2.2 + temps * 5.), 12.);
        float strate = smoothstep(.55, .9, abs(fract(vL.y * 15.) - .5) * 2.) * smoothstep(26., 9., vD);
        float vitre = step(.5, vRole);
        c = vC * (.26 + 1.35 * bord + .45 * onde + .09 * strate) * mix(1., .55, vitre) + clair * pow(bord, 3.) * .8;
        a = mix(.46, .60, vitre) + .3 * bord;
      }
      // Traversable : seulement un contour strié, clairement immatériel
      float fantome = 1. - SOLIDE;
      float raie = .25 + .75 * step(.5, fract(gl_FragCoord.y / 6.));
      c *= mix(1., .62 * raie, fantome); a *= mix(1., .22, fantome);
      c += clair * 2.5 * (1. - smoothstep(0., .10, f));
      // De loin, la matière s'illumine : on ne la confond pas avec une voiture garée
      c = mix(c, c * 1.5 + vC * .42, smoothstep(12., 60., vD) * SOLIDE);
      // Bonne distance pour un frôlement : la bordure s'embrase et bat
      c += mix(clair, vec3(1.), .5) * PROCHE * (.75 + .25 * sin(temps * 26.)) * (3.4 * smoothstep(.55, .12, nv) + .25);
      a = max(a, PROCHE * smoothstep(.55, .2, nv));
      float loin = exp(-vD * vD * densite * densite * .35);
      gl_FragColor = vec4(c * loin, a) * vA;
    }`,
});

/** Reflet de la carrosserie dans la route mouillée. */
const matReflet = () => corps({
  defines: { REFLET: 1 },
  depthWrite: false, side: BackSide, blending: AdditiveBlending,
  fragmentShader: /* glsl */ `${GLSL_MATIERE}
    void main() {
      if (formation() < 0. || vRole > 5.5) discard;
      float g = hash(vec3(floor(gl_FragCoord.x / 3.), 1., 1.));
      float force = vRole > 1.5 && vRole < 3.5 ? 1.1 : .16 + .30 * pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.);
      gl_FragColor = vec4(vC * force * (.55 + .45 * g) * exp(-vL.y * 1.1) * vA * (.45 + .55 * SOLIDE), 1.);
    }`,
});

/** Lueur au sol : un simple halo peint, aucune vraie lumière. */
const matSol = () => materiau({
  transparent: true, depthWrite: false, blending: AdditiveBlending,
  vertexShader: 'attribute vec4 teinte, etat; varying vec2 p; varying vec4 c; void main() { p = position.xz; c = teinte; c.rgb *= 1. + 1.6 * max(etat.y - 1., 0.); gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `varying vec2 p; varying vec4 c;
    void main() {
      vec2 q = abs(p) - vec2(.72, 1.85);
      float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
      float bord = smoothstep(1., .35, length(p / vec2(3.2, 4.6)));
      gl_FragColor = vec4(c.rgb * (.85 * exp(-abs(d - .1) * 3.6) + .34 * exp(-max(d, 0.) * 1.3)) * bord * c.a, 1.);
    }`,
});

const matSillage = () => materiau({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  vertexShader: 'attribute vec4 teinte; attribute vec2 bande; varying vec4 c; varying vec2 b; void main() { c = teinte; b = bande; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `varying vec4 c; varying vec2 b;
    void main() {
      float x = abs(b.x), filet = exp(-pow((x - .82) * 9., 2.));
      gl_FragColor = vec4(c.rgb * c.a * (filet * 1.5 + .16 * (1. - x * x)) * pow(1. - clamp(b.y, 0., 1.), 1.6), 1.);
    }`,
});

/** Éclats lumineux qui quittent la voiture et vont former l'écho. Tout est calculé par la carte graphique. */
const ECLATS = 2600;
/** Points de départ des éclats, répartis sur la carrosserie. */
function semer(source: BufferGeometry, depart: Float32Array) {
  const n = ECLATS, r = hasard(77), p = source.attributes.position, total = p.count / 3;
  for (let i = 0; i < n; i++) {
    const t = Math.floor(r() * total) * 3;
    let u = r(), v = r();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    for (let k = 0; k < 3; k++) depart[i * 3 + k] = p.array[t * 3 + k] * (1 - u - v) + p.array[(t + 1) * 3 + k] * u + p.array[(t + 2) * 3 + k] * v;
  }
}
function creerNaissance() {
  const n = ECLATS, r = hasard(78), depart = new Float32Array(n * 3), alea = Float32Array.from({ length: n * 4 }, r);
  const g = new InstancedBufferGeometry(), plan = new PlaneGeometry(1, 1);
  g.index = plan.index;
  g.setAttribute('position', plan.attributes.position);
  g.setAttribute('depart', new InstancedBufferAttribute(depart, 3));
  g.setAttribute('alea', new InstancedBufferAttribute(alea, 4));
  g.instanceCount = n;
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { t: { value: 0 }, A: { value: new Matrix4() }, B: { value: new Matrix4() }, couleur: { value: new Color() } },
    vertexShader: /* glsl */ `
      attribute vec3 depart; attribute vec4 alea; uniform float t; uniform mat4 A, B; varying float v, s; varying vec2 q;
      vec3 place(float k) {
        vec3 a = (A * vec4(depart, 1.)).xyz, b = (B * vec4(depart, 1.)).xyz;
        float e = k * k * (3. - 2. * k), arc = sin(k * 3.14159), an = alea.y * 6.28318 + k * 3.;
        vec3 av = normalize(b - a + vec3(.001)), cote = normalize(cross(vec3(0., 1., 0.), av));
        // Double hélice évasée entre la voiture et son écho
        vec3 o = (cote * cos(an) + vec3(0., 1., 0.) * abs(sin(an))) * arc * (.35 + 2.1 * alea.z * alea.z);
        return mix(a, b, e) + o + vec3(0., .25, 0.) * arc;
      }
      void main() {
        float k = clamp((t - alea.x * .6) / (.5 + .4 * alea.w), 0., 1.);
        s = k; q = position.xy * 2.;
        // Éclosion puis extinction à l'arrivée
        v = smoothstep(0., .06, t) * (1. - smoothstep(.82, 1., k)) * smoothstep(1.7, 1.2, t);
        vec4 a = viewMatrix * vec4(place(k), 1.), b = viewMatrix * vec4(place(max(k - .045, 0.)), 1.);
        vec2 d = a.xy - b.xy; float l = length(d); d = l > .002 ? d / l : vec2(1., 0.);
        float taille = mix(.020, .055, alea.w) * (1. + .012 * -a.z);
        vec4 m = mix(b, a, position.x + .5);
        m.xy += (d * position.x + vec2(-d.y, d.x) * position.y) * taille * step(.001, v);
        v *= smoothstep(.8, 2.5, -m.z);
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: 'varying float v, s; varying vec2 q; uniform vec3 couleur; void main() { gl_FragColor = vec4(mix(vec3(1.), couleur, smoothstep(0., .35, s)) * 2.6 * v * (1. - abs(q.y)) * smoothstep(-1.1, .4, q.x), 1.); }',
  });
  const m = new Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 6;
  return m;
}

/** Dessine tous les échos : carrosseries, reflets, lueurs au sol, sillages et naissance. */
export class Echos {
  readonly groupe = new Group();
  private readonly calques: InstancedMesh[] = [];
  private readonly etat = new InstancedBufferAttribute(new Float32Array(NOMBRE * 4), 4).setUsage(DynamicDrawUsage);
  private readonly teinte = new InstancedBufferAttribute(new Float32Array(NOMBRE * 4), 4).setUsage(DynamicDrawUsage);
  private readonly sillage: Mesh;
  private readonly reflet: InstancedMesh;
  private readonly naissance: Mesh;
  private naissant: Echo | null = null;
  private readonly solidite = new Float32Array(NOMBRE);
  private readonly nitro = new Float32Array(NOMBRE);
  private readonly proche = new Float32Array(NOMBRE);
  private readonly voile = new Float32Array(NOMBRE);
  private readonly couleurs = CONFIG.echos.couleurs.map((c) => new Color(c));
  /** Poses interpolées de l'image, dans l'ordre des échos. */
  readonly poses = Array.from({ length: NOMBRE }, poseVide);
  private readonly p = poseVide();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly roulis = new Quaternion();
  private readonly v = new Vector3();
  private readonly un = new Vector3(1, 1, 1);
  private readonly geometries = new Map<Modele, BufferGeometry>();
  private readonly miroir = new Matrix4().makeScale(1, -1.08, 1);

  constructor() {
    const g = new BufferGeometry();
    const sol = new PlaneGeometry(6.4, 9.2).rotateX(-Math.PI / 2);
    sol.setAttribute('teinte', this.teinte);
    sol.setAttribute('etat', this.etat);
    const calque = (geo: BufferGeometry, mat: ShaderMaterial, ordre: number) => {
      const x = new InstancedMesh(geo, mat, NOMBRE);
      x.instanceMatrix.setUsage(DynamicDrawUsage);
      x.frustumCulled = false;
      x.renderOrder = ordre;
      this.groupe.add(x);
      return x;
    };
    this.reflet = calque(g, matReflet(), 1.5);
    this.calques.push(calque(sol, matSol(), 2.2), calque(g, matProfondeur(), 3), calque(g, matCorps(), 3.1));

    const n = NOMBRE * (SEGMENTS + 1) * 2, s = new BufferGeometry(), idx: number[] = [], b = new Float32Array(n * 2);
    for (let e = 0; e < NOMBRE; e++) for (let i = 0; i <= SEGMENTS; i++) {
      const o = (e * (SEGMENTS + 1) + i) * 2;
      b.set([-1, i / SEGMENTS, 1, i / SEGMENTS], o * 2);
      if (i < SEGMENTS) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    s.setIndex(idx);
    s.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage));
    s.setAttribute('teinte', new BufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage));
    s.setAttribute('bande', new BufferAttribute(b, 2));
    this.sillage = new Mesh(s, matSillage());
    this.sillage.frustumCulled = false;
    this.sillage.renderOrder = 2.1;
    this.naissance = creerNaissance();
    this.naissance.visible = false;
    this.groupe.add(this.sillage, this.naissance);
  }

  /** Les échos rejouent la voiture du joueur : ils en prennent la carrosserie. */
  prendreForme(M: Modele) {
    let g = this.geometries.get(M);
    if (!g) {
      this.geometries.set(M, g = geometrieEcho(M));
      g.setAttribute('etat', this.etat);
      g.setAttribute('teinte', this.teinte);
    }
    this.reflet.geometry = this.calques[1].geometry = this.calques[2].geometry = g;
    COTES.roueAvant.value.set(M.forme.roues.xAvant, M.forme.roues.zAvant);
    COTES.sortie.value = M.sorties.z - .06;
    const d = this.naissance.geometry.attributes.depart;
    semer(g, d.array as Float32Array);
    d.needsUpdate = true;
  }
  /** Mode photo : aucun écho ne s'efface devant la caméra. */
  entiers = false;

  set refletVisible(oui: boolean) { this.reflet.visible = oui; }

  /** Au chargement : force un vrai dessin de chaque calque, pour ne pas figer la première naissance. */
  prechauffer() {
    for (const c of [...this.calques, this.reflet]) c.count = NOMBRE;
    this.sillage.geometry.setDrawRange(0, 6);
  }

  naitre(e: Echo) {
    this.naissant = e;
    this.solidite[e.numero - 1] = this.nitro[e.numero - 1] = 0;
    this.voile[e.numero - 1] = 1;
    (this.naissance.material as ShaderMaterial).uniforms.couleur.value.setHex(e.couleur);
  }

  /** `reste` : temps entre le dernier pas de simulation et l'image, comme pour la voiture. */
  mettreAJour(echos: readonly Echo[], voiture: Matrix4, reste: number, dt: number) {
    const { calques, etat, teinte } = this, n = echos.length;
    for (const c of calques) c.count = n;
    this.reflet.count = n;
    this.groupe.visible = n > 0;
    if (!n) { this.naissant = null; return; }
    const pos = this.sillage.geometry.attributes.position.array as Float32Array, tei = this.sillage.geometry.attributes.teinte.array as Float32Array;
    let o = 0;
    echos.forEach((e, i) => {
      const age = Math.max(0, e.age - reste), p = e.lire(age, this.poses[i]), c = this.couleurs[(e.numero - 1) % NOMBRE];
      const sol = poser(p.x, p.z, p.trajectoire + p.glisse);
      this.q.setFromEuler(this.e.set(sol.tangage, p.trajectoire + p.glisse, sol.roulis, 'YXZ'));
      this.roulis.setFromAxisAngle(this.v.set(0, 0, 1), borner(p.glisse * .09, -.06, .06));
      this.m.compose(this.v.set(p.x, sol.y + .005, p.z), this.q.multiply(this.roulis), this.un);
      for (const k of calques) k.setMatrixAt(i, this.m);
      if (e === this.naissant) (this.naissance.material as ShaderMaterial).uniforms.B.value.copy(this.m);
      this.reflet.setMatrixAt(i, this.m.multiply(this.miroir));

      this.solidite[i] = amortir(this.solidite[i], e.solide ? 1 : 0, 9, dt);
      this.nitro[i] = amortir(this.nitro[i], p.nitro ? 1 : 0, 14, dt);
      this.proche[i] = amortir(this.proche[i], e.proche && e.solide ? 1 : 0, 16, dt);
      // Entre la caméra et la voiture, il s'efface pour ne jamais boucher la vue.
      const gene = !this.entiers && !e.proche && e.devant < 1 && e.devant > -11 && Math.abs(e.gauche) < 3.4;
      this.voile[i] = this.entiers ? 1 : amortir(this.voile[i], gene ? .16 : 1, 8, dt);
      const forme = e.age < 1.5 ? lisser(-.12, .8, age) : 1;
      etat.setXYZW(i, forme >= .995 ? 1 : forme, this.solidite[i] + this.proche[i], this.nitro[i], borner(p.direction * .42 - p.glisse * .95, -.52, .52));
      teinte.setXYZW(i, c.r, c.g, c.b, this.voile[i] * Math.min(1, forme * 1.6));

      // Sillage : relu dans l'enregistrement, donc exactement sur la trace
      const force = (.55 + .5 * this.nitro[i] + (p.drift ? .35 : 0)) * this.voile[i] * lisser(6, 25, p.vitesse) * forme;
      let sx = Math.cos(p.trajectoire), sz = -Math.sin(p.trajectoire);
      for (let k = 0; k <= SEGMENTS; k++) {
        const a = e.lire(age, this.p, k * PAS_SILLAGE);
        sx = Math.cos(a.trajectoire); sz = -Math.sin(a.trajectoire);
        const y = SOL.hauteur(a.x, a.z) + .03;
        pos.set([a.x + sx * .8, y, a.z + sz * .8, a.x - sx * .8, y, a.z - sz * .8], o * 3);
        tei.set([c.r, c.g, c.b, force, c.r, c.g, c.b, force], o * 4);
        o += 2;
      }
    });
    this.sillage.geometry.setDrawRange(0, n * SEGMENTS * 6);
    this.sillage.geometry.attributes.position.needsUpdate = this.sillage.geometry.attributes.teinte.needsUpdate = true;
    etat.needsUpdate = teinte.needsUpdate = this.reflet.instanceMatrix.needsUpdate = true;
    for (const c of calques) c.instanceMatrix.needsUpdate = true;

    const u = (this.naissance.material as ShaderMaterial).uniforms;
    u.t.value = this.naissant ? this.naissant.age : 9;
    u.A.value.copy(voiture);
    this.naissance.visible = u.t.value < 1.7;
    if (!this.naissance.visible) this.naissant = null;
  }
}
