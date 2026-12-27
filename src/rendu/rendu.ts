import { AdditiveBlending, RGBFormat, UnsignedInt101111Type, LinearFilter, NoBlending, NoToneMapping, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, type Camera, type Scene } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG, type Qualite } from '../config';
import { borner } from '../coeur/maths';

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
    flou: { value: 0 }, fuite: { value: new Vector2(.5, .55) }, onde: { value: 0 }, forceOnde: { value: 1 }, epicentre: { value: new Vector2(.5, .35) }, lisse: { value: 0 }, texel: { value: new Vector2() },
  },
  vertexShader: SOMMET,
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D scene, halo; uniform float zone, bloom, exposition, vignettage, temps, format, flou, lisse, onde, forceOnde;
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
      c += (fract(sin(dot(gl_FragCoord.xy + temps, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
      gl_FragColor = vec4(c, 1.);
    }`,
});

/** Couleurs HDR sur 32 bits au lieu de 64 : moitié moins de mémoire à déplacer, sans différence visible. */
const HDR = { format: RGBFormat, type: UnsignedInt101111Type } as const;
const NIVEAUX = 5;

export class Rendu {
  readonly gl: WebGLRenderer;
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

  constructor(conteneur: HTMLElement, private readonly scene: Scene, private readonly camera: Camera & { aspect: number }, qualite: Qualite) {
    this.qualite = CONFIG.qualites[qualite];
    this.gl = new WebGLRenderer({ antialias: false, depth: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = NoToneMapping;
    this.gl.autoClear = false;
    this.gl.info.autoReset = false;
    conteneur.prepend(this.gl.domElement);
    this.cible = new WebGLRenderTarget(1, 1, { ...HDR, samples: this.qualite.anticrenelage });
    for (let i = 0; i < NIVEAUX; i++) this.halos.push(new WebGLRenderTarget(1, 1, { ...HDR, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    this.chrono = this.gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2');
  }

  redimensionner(l: number, h: number) {
    const d = Math.min(devicePixelRatio, this.qualite.densitePixelsMax);
    this.gl.setPixelRatio(d);
    this.gl.setSize(l, h);
    const L = Math.round(l * d), H = Math.round(h * d);
    this.cible.setSize(L, H);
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

  private get reduite() { const Q = CONFIG.qualites; return this.qualite === Q.basse || this.qualite === Q.eco; }

  /** Tient la cadence : d'abord la qualité, ensuite la définition, par petits pas. */
  surveiller(dt: number) {
    if (!this.adaptatif || dt > 0.3) return;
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

  declencherOnde(force = 1) { this.onde = 0.03; this.forceOnde = force; }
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

    // Halo : pyramide de cinq images de plus en plus petites
    const r = (this.reduire.material as ShaderMaterial).uniforms, a = (this.agrandir.material as ShaderMaterial).uniforms;
    this.halos.forEach((c, i) => {
      const source = i ? this.halos[i - 1] : this.cible;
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

    u.scene.value = this.cible.texture;
    u.halo.value = this.halos[0].texture;
    u.zone.value = s;
    u.forceOnde.value = this.forceOnde;
    u.onde.value = this.onde < 1 ? this.onde : 0;
    u.flou.value = this.qualite.flou ? vitesse * CONFIG.rendu.flouVitesse : 0;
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
