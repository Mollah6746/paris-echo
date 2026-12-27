import { AdditiveBlending, DepthTexture, HalfFloatType, RGBAFormat, RGBFormat, UnsignedInt101111Type, LinearFilter, NoBlending, NoToneMapping, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, WebGLRenderer, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG, type Qualite } from '../config';
import { CONFORT } from '../coeur/confort';
import { borner } from '../coeur/maths';
import { telephone } from '../interface/tactile';

const SOMMET = 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const reduction = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, blending: NoBlending,
  uniforms: { t: { value: null }, pas: { value: new Vector2() }, zone: { value: 1 }, seuil: { value: 0 } },
  vertexShader: SOMMET,
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D t; uniform vec2 pas; uniform float zone, seuil;
    vec3 lire(vec2 d) {
      vec3 c = min(texture2D(t, min((q + d * pas) * zone, vec2(zone) - pas * zone * .5)).rgb, vec3(24.));
      if (seuil > 0.) {
        float l = max(c.r, max(c.g, c.b));
        // Pondération : un pixel isolé très brillant ne doit pas scintiller.
        c *= max(l - seuil, 0.) / max(l, 1e-4) / (1. + l * .12);
      }
      return c;
    }
    void main() { gl_FragColor = vec4((lire(vec2(-1, -1)) + lire(vec2(1, -1)) + lire(vec2(-1, 1)) + lire(vec2(1, 1))) * .25, 1.); }`,
});

/** Mode photo : flou d'arrière-plan en disque, la mise au point restant sur la voiture. */
const profondeur = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, blending: NoBlending,
  uniforms: { t: { value: null }, z: { value: null }, proche: { value: .2 }, loin: { value: 620 }, mise: { value: 6 }, ouverture: { value: 0 }, format: { value: 1 }, sol: { value: new Vector4() }, pente: { value: 1 } },
  vertexShader: SOMMET,
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D t, z; uniform float proche, loin, mise, ouverture, format, pente; uniform vec4 sol;
    /** Rayon du flou, en part de la hauteur de l'image. La voiture entière reste nette. */
    float rayon(vec2 p) {
      float d = texture2D(z, p).r, m = 2. * proche * loin / (loin + proche - (2. * d - 1.) * (loin - proche));
      // La route n'écrit pas sa profondeur (les reflets passent dessous) : on la retrouve par le plan où roule la voiture
      vec2 e = (p * 2. - 1.) * pente; float r = sol.w / dot(sol.xyz, vec3(e.x * format, e.y, -1.));
      if (r > 0.) m = min(m, r);
      return min(ouverture * max(abs(m - mise) - 3., 0.) / m, ouverture) * .030;
    }
    void main() {
      vec3 c = texture2D(t, q).rgb; float r0 = rayon(q), n = 1.;
      float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.28318;
      for (int i = 1; i < 90; i++) {
        float k = sqrt(float(i) / 90.) * .030 * ouverture, a = float(i) * 2.39996 + g;
        vec2 p = q + vec2(cos(a) / format, sin(a)) * k;
        // Un point ne déborde que s'il est lui-même assez flou : la voiture ne bave pas sur le fond
        float w = smoothstep(k * .8, k * 1.05, max(rayon(p), 1e-5)) * step(k, max(r0, rayon(p)) * 1.05);
        c += min(texture2D(t, p).rgb, vec3(24.)) * w; n += w;
      }
      gl_FragColor = vec4(c / n, 1.);
    }`,
});

/** Réglages du mode photo. */
export interface ReglagesPhoto { /** 0 à 1. */ ouverture: number; /** Distance de mise au point (m). */ mise: number; /** Plan de la route vu de la caméra : normale et distance. */ sol: Vector4; lumiere: number; file: number; /** Rang dans CONFIG.photo.filtres. */ filtre: number }

const agrandissement = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, blending: AdditiveBlending, transparent: true,
  uniforms: { t: { value: null }, pas: { value: new Vector2() }, poids: { value: 1 } },
  vertexShader: SOMMET,
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D t; uniform vec2 pas; uniform float poids;
    void main() {
      vec3 c = texture2D(t, q).rgb * 4.;
      c += (texture2D(t, q + vec2(pas.x, 0.)).rgb + texture2D(t, q - vec2(pas.x, 0.)).rgb + texture2D(t, q + vec2(0., pas.y)).rgb + texture2D(t, q - vec2(0., pas.y)).rgb) * 2.;
      c += texture2D(t, q + pas).rgb + texture2D(t, q - pas).rgb + texture2D(t, q + vec2(pas.x, -pas.y)).rgb + texture2D(t, q + vec2(-pas.x, pas.y)).rgb;
      gl_FragColor = vec4(c / 16. * poids, 1.);
    }`,
});

/** Dernière passe : flou de vitesse, onde de choc, halo, courbe filmique, étalonnage, vignettage, grain. */
const finale = () => new ShaderMaterial({
  depthTest: false, depthWrite: false, blending: NoBlending,
  uniforms: {
    scene: { value: null }, halo: { value: null }, zone: { value: 1 }, bloom: { value: CONFIG.rendu.bloomForce },
    exposition: { value: CONFIG.rendu.exposition }, vignettage: { value: CONFIG.rendu.vignettage }, temps: { value: 0 }, format: { value: 1 },
    flou: { value: 0 }, fuite: { value: new Vector2(.5, .55) }, onde: { value: 0 }, forceOnde: { value: 1 }, epicentre: { value: new Vector2(.5, .35) }, lisse: { value: 0 }, filtre: { value: 0 }, texel: { value: new Vector2() },
  },
  vertexShader: SOMMET,
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D scene, halo; uniform float zone, bloom, exposition, vignettage, temps, format, flou, lisse, onde, forceOnde, filtre;
    uniform vec2 fuite, epicentre, texel;
    vec3 lire(vec2 p) { return min(texture2D(scene, clamp(p, vec2(0.), 1. - texel) * zone).rgb, vec3(40.)); }
    float clarte(vec3 c) { float l = dot(c, vec3(.3, .6, .1)); return l / (l + .25); }
    /** Bords adoucis sans anticrénelage matériel : on moyenne le long du contour, jamais en travers. */
    vec3 adoucir(vec2 p, vec3 c) {
      vec2 k = texel / zone * .75;
      vec3 a = lire(p + vec2(-k.x, -k.y)), b = lire(p + vec2(k.x, -k.y)), d = lire(p + vec2(-k.x, k.y)), f = lire(p + k);
      float la = clarte(a), lb = clarte(b), ld = clarte(d), lf = clarte(f), lc = clarte(c);
      float bas = min(lc, min(min(la, lb), min(ld, lf))), haut = max(lc, max(max(la, lb), max(ld, lf)));
      if (haut - bas < max(.03, haut * .12)) return c;
      vec2 v = vec2(ld + lf - la - lb, la + ld - lb - lf);
      v = clamp(v / (min(abs(v.x), abs(v.y)) + .02), -4., 4.) * texel / zone;
      vec3 r = .5 * (lire(p - v * .167) + lire(p + v * .167)), s = r * .5 + .25 * (lire(p - v * .5) + lire(p + v * .5));
      float ls = clarte(s);
      return ls < bas || ls > haut ? r : s;
    }
    vec3 film(vec3 x) {
      // Courbe ACES ajustée (Stephen Hill)
      const mat3 e = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
      const mat3 s = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
      x = e * x;
      x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
      return clamp(s * x, 0., 1.);
    }
    void main() {
      vec2 p = q;
      float anneau = 0.;
      if (onde > 0.) {
        vec2 d = (q - epicentre) * vec2(format, 1.);
        float r = length(d), front = onde * 1.25;
        anneau = exp(-pow((r - front) / .055, 2.)) * (1. - onde) * (1. - onde) * forceOnde;
        p -= d / max(r, 1e-3) * anneau * .028;
      }
      vec3 c;
      vec2 v = p - fuite;
      // Le flou ne touche que les bords : la voiture et le point de fuite restent nets.
      float f = flou * smoothstep(.20, .62, length(v * vec2(1.15, 1.)));
      if (f > .002) {
        float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        c = vec3(0.);
        for (int i = 0; i < 8; i++) c += lire(p - v * f * (float(i) + g) / 8.);
        c /= 8.;
      } else { c = lire(p); if (lisse > .5) c = adoucir(p, c); }
      c += texture2D(halo, p).rgb * bloom;
      c += vec3(.10, .35, .55) * anneau * .35;
      c *= exposition;
      vec2 w = (q - .5) * vec2(mix(1., format, .35), 1.);
      c *= 1. - vignettage * smoothstep(.28, .95, length(w) * 1.25);
      c = film(c);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
      // Ombres bleu nuit, hautes lumières légèrement chaudes
      float l = dot(c, vec3(.2126, .7152, .0722));
      c += vec3(-.006, .002, .026) * (1. - smoothstep(0., .45, l));
      c *= mix(vec3(1.), vec3(1.03, 1.0, .965), smoothstep(.45, 1., l));
      c = mix(vec3(l), c, 1.08);
      if (filtre > .5) {
        l = clamp(dot(c, vec3(.2126, .7152, .0722)), 0., 1.);
        if (filtre < 1.5) c = vec3(1.04, 1.03, 1.) * pow(smoothstep(-.02, .92, dot(c, vec3(.38, .47, .15))), .92);
        else if (filtre < 2.5) c = mix(vec3(l), c, .74) * vec3(.94, .88, .78) + vec3(.050, .044, .052) + (fract(sin(dot(floor(gl_FragCoord.xy / 1.5), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .055;
        else if (filtre < 3.5) c = mix(c, vec3(1.42, .90, .46) * pow(l, .92) + vec3(.012, .008, .022), .68);
        else c = max(mix(vec3(l), c, 1.5) + mix(vec3(.055, -.012, .115), vec3(-.02, .02, .05), smoothstep(0., .5, l)), 0.);
      }
      c += (fract(sin(dot(gl_FragCoord.xy + temps, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
      gl_FragColor = vec4(c, 1.);
    }`,
});

/** Couleurs HDR sur 32 bits au lieu de 64 : moitié moins de mémoire à déplacer, sans différence visible. */
const COMPACT = { format: RGBFormat, type: UnsignedInt101111Type } as const, LARGE = { format: RGBAFormat, type: HalfFloatType } as const;
const NIVEAUX = 5;

export class Rendu {
  readonly gl: WebGLRenderer;
  /** Réglages du mode photo, quand il est ouvert. */
  photo: ReglagesPhoto | null = null;
  private flouter: FullScreenQuad | null = null;
  private cibleFloue: WebGLRenderTarget | null = null;
  qualite: (typeof CONFIG.qualites)[Qualite];
  /** Appelé quand la cadence réclame une autre qualité. */
  onQualite: ((q: Qualite) => void) | null = null;
  private lent = 0;
  private libre = 0;
  /** Une seule remontée, pour ne pas osciller ; rebrancher le chargeur en autorise une autre. */
  remontees = 1;
  /** Part de la définition réellement calculée. On ne change que la zone dessinée : aucune réallocation, donc aucun à-coup. */
  echelle = 1;
  /** Désactivé pendant les mesures. */
  adaptatif = true;
  /** Durée moyenne d'une image côté GPU, en millisecondes (0 si le navigateur ne la fournit pas). */
  tempsGpu = 0;
  private readonly format: typeof COMPACT | typeof LARGE;
  private readonly cible: WebGLRenderTarget;
  private readonly halos: WebGLRenderTarget[] = [];
  private readonly reduire = new FullScreenQuad(reduction());
  private readonly agrandir = new FullScreenQuad(agrandissement());
  private readonly finir = new FullScreenQuad(finale());
  private readonly chrono: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private requete: WebGLQuery | null = null;
  private images = 0;
  private moyenne = 1 / 60;
  private onde = 1;

  constructor(conteneur: HTMLElement, public scene: Scene, private readonly camera: PerspectiveCamera, qualite: Qualite) {
    this.qualite = CONFIG.qualites[qualite];
    this.gl = new WebGLRenderer({ antialias: false, depth: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = NoToneMapping;
    this.gl.autoClear = false;
    this.gl.info.autoReset = false;
    conteneur.prepend(this.gl.domElement);
    // Certains téléphones ne savent pas dessiner dans ce format compact : on prend alors le format courant, deux fois plus lourd
    const HDR = this.gl.getContext().getExtension('EXT_color_buffer_float') ? COMPACT : LARGE;
    this.format = HDR;
    this.cible = new WebGLRenderTarget(1, 1, { ...HDR, samples: this.qualite.anticrenelage });
    for (let i = 0; i < NIVEAUX; i++) this.halos.push(new WebGLRenderTarget(1, 1, { ...HDR, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    this.chrono = this.gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
  }

  /** Pixels calculés par point de l'écran. */
  get densite() { return Math.min(devicePixelRatio, telephone() ? this.qualite.densiteTelephone : this.qualite.densitePixelsMax); }
  /** Sur un petit écran, une goutte doit rester plus large qu'un pixel calculé. */
  get finessePluie() { return Math.max(1, .95 / (telephone() ? Math.min(innerWidth, innerHeight) * this.densite / 1080 : this.qualite.densitePixelsMax)); }

  redimensionner(l: number, h: number, d: number = this.densite) {
    this.gl.setPixelRatio(d);
    this.gl.setSize(l, h);
    const L = Math.round(l * d), H = Math.round(h * d);
    this.cible.setSize(L, H);
    this.cibleFloue?.setSize(L, H);
    this.halos.forEach((c, i) => c.setSize(Math.max(2, L >> (i + 2)), Math.max(2, H >> (i + 2))));
    const u = (this.finir.material as ShaderMaterial).uniforms;
    u.format.value = l / h;
    u.texel.value.set(1 / L, 1 / H);
    this.camera.aspect = l / h;
  }

  changerQualite(q: Qualite) {
    this.qualite = CONFIG.qualites[q];
    this.cible.dispose();
    this.cible.samples = this.qualite.anticrenelage;
    this.echelle = 1;
    this.lent = this.libre = this.images = this.tempsGpu = 0;
    this.moyenne = 1 / 60;
    this.redimensionner(innerWidth, innerHeight);
  }

  /** Compile les matériaux d'un objet à l'avance, sans figer l'image, pour le rendu de cette scène. */
  preparer(o: Object3D, scene: Scene) {
    const avant = this.gl.getRenderTarget();
    this.gl.setRenderTarget(this.cible);
    const p = this.gl.compileAsync(o, this.camera, scene);
    this.gl.setRenderTarget(avant);
    return p;
  }

  /** Ouvre ou ferme le mode photo : pleine qualité, et profondeur lisible pour le flou d'arrière-plan. */
  modePhoto(p: ReglagesPhoto | null, retour: Qualite) {
    this.photo = p;
    this.cible.depthTexture?.dispose();
    this.cible.depthTexture = p ? new DepthTexture(1, 1) : null;
    if (p) {
      this.flouter ??= new FullScreenQuad(profondeur());
      this.cibleFloue ??= new WebGLRenderTarget(1, 1, { ...this.format, depthBuffer: false });
    } else { this.cibleFloue?.dispose(); this.cibleFloue = null; }
    this.changerQualite(p ? 'haute' : retour);
  }

  /** Image finale agrandie, copiée dans une toile neuve ; `cadre` : proportions voulues (0 : tout l'écran). */
  photographier(cadre: number, grand: number): HTMLCanvasElement {
    const l = innerWidth, h = innerHeight, toile = document.createElement('canvas');
    const lc = cadre ? Math.min(l, h * cadre) : l, hc = cadre ? lc / cadre : h, d = Math.min(grand / Math.max(lc, hc), 4096 / Math.max(l, h));
    this.redimensionner(l, h, d);
    this.dessiner(0);
    const g = this.gl.domElement;
    toile.width = Math.round(lc * d); toile.height = Math.round(hc * d);
    toile.getContext('2d')!.drawImage(g, Math.round((g.width - toile.width) / 2), Math.round((g.height - toile.height) / 2), toile.width, toile.height, 0, 0, toile.width, toile.height);
    this.redimensionner(l, h);
    this.dessiner(0);
    return toile;
  }

  private get reduite() { const Q = CONFIG.qualites; return this.qualite === Q.basse || this.qualite === Q.eco; }

  /** Tient la cadence : d'abord la qualité, ensuite la définition, par petits pas. */
  surveiller(dt: number) {
    // Durée nulle ou négative : première image datée d’avant la fin d’un chargement lent
    if (!this.adaptatif || dt <= 0 || dt > 0.3) return;
    this.moyenne += (dt - this.moyenne) * Math.min(1, dt * 2.5);
    if (this.onQualite) {
      const R = CONFIG.rendu, Q = CONFIG.qualites, eco = this.qualite === Q.eco, basse = this.reduite;
      this.lent = !eco && this.moyenne > 1 / R.ipsMin ? this.lent + dt : 0;
      if (this.lent > R.delaiBaisse) { this.onQualite(basse || this.moyenne > 1 / R.ipsEco ? 'eco' : 'basse'); return; }
      this.libre = basse && this.remontees > 0 && this.echelle === 1 && this.tempsGpu > 0 && this.tempsGpu < R.gpuLibre && this.moyenne < 1 / 57 ? this.libre + dt : 0;
      if (this.libre > R.delaiHausse) { this.remontees--; this.onQualite('moyenne'); return; }
    }
    if (++this.images < 45) return;
    const R = CONFIG.rendu, min = this.qualite.echelleMin;
    let pas = 0;
    // Trop lent même en qualité réduite : on réduit, quelle qu'en soit la cause.
    if (this.moyenne > 1 / R.ipsMin && this.reduite) pas = -0.05;
    else if (this.tempsGpu > 0) pas = this.tempsGpu > R.gpuMax ? -0.05 : this.tempsGpu < R.gpuConfort && this.moyenne < R.imageMax ? 0.05 : 0;
    else if (this.moyenne > R.imageMax) pas = -0.05;
    if (!pas) return;
    this.images = 0;
    this.echelle = borner(this.echelle + pas, min, 1);
  }

  declencherOnde(force = 1) { if (CONFORT.calme) return; this.onde = 0.03; this.forceOnde = force; }
  private forceOnde = 1;
  avancer(dt: number) { this.onde = Math.min(1, this.onde + dt * 1.9); }

  dessiner(dt: number, vitesse = 0) {
    const g = this.gl, s = this.echelle, u = (this.finir.material as ShaderMaterial).uniforms;
    g.info.reset();
    const mesurer = this.demarrerMesure();
    const L = Math.round(this.cible.width * s), H = Math.round(this.cible.height * s);
    this.cible.viewport.set(0, 0, L, H);
    this.cible.scissor.set(0, 0, L, H);
    this.cible.scissorTest = s < 1;
    g.setRenderTarget(this.cible);
    g.clear();
    g.render(this.scene, this.camera);

    // Mode photo : le flou passe avant le halo, pour que les lumières s'étalent en disques
    const net = this.cible, F = this.photo?.ouverture ? this.cibleFloue : null;
    if (F) {
      const f = (this.flouter!.material as ShaderMaterial).uniforms;
      f.t.value = net.texture; f.z.value = net.depthTexture; f.proche.value = this.camera.near; f.loin.value = this.camera.far;
      f.mise.value = this.photo!.mise; f.ouverture.value = this.photo!.ouverture; f.format.value = this.camera.aspect;
      f.sol.value.copy(this.photo!.sol); f.pente.value = Math.tan(this.camera.fov * Math.PI / 360);
      g.setRenderTarget(F);
      this.flouter!.render(g);
    }
    const image = F ?? net;

    // Halo : pyramide de cinq images de plus en plus petites
    const r = (this.reduire.material as ShaderMaterial).uniforms, a = (this.agrandir.material as ShaderMaterial).uniforms;
    this.halos.forEach((c, i) => {
      const source = i ? this.halos[i - 1] : image;
      r.t.value = source.texture;
      r.zone.value = i ? 1 : s;
      r.seuil.value = i ? 0 : CONFIG.rendu.bloomSeuil;
      r.pas.value.set(1 / source.width, 1 / source.height);
      g.setRenderTarget(c);
      this.reduire.render(g);
    });
    for (let i = NIVEAUX - 1; i > 0; i--) {
      a.t.value = this.halos[i].texture;
      a.pas.value.set(1 / this.halos[i].width, 1 / this.halos[i].height);
      a.poids.value = CONFIG.rendu.bloomRayon;
      g.setRenderTarget(this.halos[i - 1]);
      this.agrandir.render(g);
    }

    u.scene.value = image.texture;
    u.filtre.value = this.photo?.filtre ?? 0;
    u.exposition.value = CONFIG.rendu.exposition * (this.photo?.lumiere ?? 1);
    u.halo.value = this.halos[0].texture;
    u.zone.value = s;
    u.forceOnde.value = this.forceOnde;
    u.onde.value = this.onde < 1 ? this.onde : 0;
    u.flou.value = this.photo ? this.photo.file * CONFIG.rendu.flouVitesse * 2 : this.qualite.flou && !CONFORT.calme ? vitesse * CONFIG.rendu.flouVitesse : 0;
    u.lisse.value = this.qualite.anticrenelage ? 0 : 1;
    u.temps.value = (u.temps.value + dt * 60) % 997;
    g.setRenderTarget(null);
    this.finir.render(g);
    if (mesurer) (g.getContext() as WebGL2RenderingContext).endQuery(this.chrono!.TIME_ELAPSED_EXT);
  }

  private demarrerMesure() {
    const c = this.chrono, g = this.gl.getContext() as WebGL2RenderingContext;
    if (!c) return false;
    if (this.requete) {
      if (!g.getQueryParameter(this.requete, g.QUERY_RESULT_AVAILABLE)) return false;
      if (!g.getParameter(c.GPU_DISJOINT_EXT)) {
        const ms = g.getQueryParameter(this.requete, g.QUERY_RESULT) / 1e6;
        this.tempsGpu = this.tempsGpu ? this.tempsGpu + (ms - this.tempsGpu) * 0.12 : ms;
      }
    }
    this.requete ??= g.createQuery();
    g.beginQuery(c.TIME_ELAPSED_EXT, this.requete!);
    return true;
  }
}
