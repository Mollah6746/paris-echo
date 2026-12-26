import { HalfFloatType, NoToneMapping, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer, type Camera, type Scene } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/addons/postprocessing/TexturePass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CONFIG } from '../config';

/** Dernière passe : exposition, courbe filmique, étalonnage bleu/ambre, vignettage, grain. */
const etalonnage = () => new ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, exposition: { value: CONFIG.rendu.exposition }, vignettage: { value: CONFIG.rendu.vignettage }, temps: { value: 0 }, format: { value: 1 } },
  vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: /* glsl */ `
    varying vec2 q; uniform sampler2D tDiffuse; uniform float exposition, vignettage, temps, format;
    vec3 film(vec3 x) {
      // Courbe ACES ajustée (Stephen Hill)
      const mat3 e = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
      const mat3 s = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
      x = e * x;
      x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
      return clamp(s * x, 0., 1.);
    }
    void main() {
      vec3 c = texture2D(tDiffuse, q).rgb * exposition;
      vec2 p = (q - .5) * vec2(mix(1., format, .35), 1.);
      c *= 1. - vignettage * smoothstep(.28, .95, length(p) * 1.25);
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

export class Rendu {
  readonly gl: WebGLRenderer;
  private readonly chaine: EffectComposer;
  /** Seule la scène est anticrénelée : le faire à chaque passe coûtait un tiers de l'image. */
  private readonly cible = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: CONFIG.rendu.anticrenelage });
  private readonly bloom: UnrealBloomPass;
  private readonly finale: ShaderPass;
  private echelle = 1;
  private moyenne = 1 / 60;
  private images = 0;

  constructor(conteneur: HTMLElement, private readonly scene: Scene, private readonly camera: Camera & { aspect: number }) {
    this.gl = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.gl.toneMapping = NoToneMapping;
    conteneur.prepend(this.gl.domElement);
    this.chaine = new EffectComposer(this.gl, new WebGLRenderTarget(1, 1, { type: HalfFloatType }));
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), CONFIG.rendu.bloomForce, CONFIG.rendu.bloomRayon, CONFIG.rendu.bloomSeuil);
    this.finale = new ShaderPass(etalonnage());
    for (const p of [new TexturePass(this.cible.texture), this.bloom, this.finale]) this.chaine.addPass(p);
  }

  redimensionner(l: number, h: number) {
    const d = Math.min(devicePixelRatio, CONFIG.rendu.densitePixelsMax) * this.echelle;
    this.gl.setPixelRatio(d);
    this.gl.setSize(l, h);
    this.cible.setSize(Math.round(l * d), Math.round(h * d));
    this.chaine.setPixelRatio(d);
    this.chaine.setSize(l, h);
    // Halo calculé en demi-résolution : bien moins cher, invisible à l'œil.
    this.bloom.setSize((l * d) / 2, (h * d) / 2);
    this.finale.uniforms.format.value = l / h;
    this.camera.aspect = l / h;
  }

  /** Baisse la définition par paliers si la machine ne tient pas la cadence. */
  surveiller(dt: number) {
    if (dt > 0.09) return;
    this.moyenne += (dt - this.moyenne) * 0.04;
    if (++this.images < 90 || this.moyenne < CONFIG.rendu.imageMax || this.echelle <= CONFIG.rendu.echelleMin) return;
    this.images = 0;
    this.moyenne = 1 / 60;
    this.echelle = Math.max(CONFIG.rendu.echelleMin, this.echelle - 0.1);
    this.redimensionner(innerWidth, innerHeight);
  }

  dessiner(dt: number) {
    this.finale.uniforms.temps.value = (this.finale.uniforms.temps.value + dt * 60) % 997;
    this.gl.setRenderTarget(this.cible);
    this.gl.render(this.scene, this.camera);
    this.chaine.render(dt);
  }
}
