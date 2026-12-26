import { AdditiveBlending, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { amortir, hasard } from '../coeur/maths';

/** Lignes d'air de l'aspiration : des filets qui coulent le long de la voiture, accrochés à elle. */
export class LignesAir {
  readonly maillage: Mesh;
  private readonly mat: ShaderMaterial;
  private readonly couleur = new Color(0xffffff);

  constructor() {
    const n = 84, r = hasard(5), alea = new Float32Array(n * 4), g = new InstancedBufferGeometry(), plan = new PlaneGeometry(1, 1, 14, 1);
    for (let i = 0; i < n; i++) alea.set([r(), r(), r(), r()], i * 4);
    g.index = plan.index;
    g.setAttribute('position', plan.attributes.position);
    g.setAttribute('alea', new InstancedBufferAttribute(alea, 4));
    g.instanceCount = n;
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      uniforms: { force: { value: 0 }, defile: { value: 0 }, couleur: { value: this.couleur } },
      vertexShader: /* glsl */ `
        attribute vec4 alea; uniform float force, defile; varying float v; varying vec2 q;
        /** Trajet d'un filet : il s'écarte pour contourner la caisse puis se referme derrière. */
        vec3 filet(float z) {
          float an = alea.x * 3.14159, ventre = exp(-pow((z + .2) / 2.4, 2.));
          float r = 1.05 + .9 * alea.y * alea.y + .35 * ventre;
          return vec3(cos(an) * r, .12 + abs(sin(an)) * r * .92, z);
        }
        void main() {
          float t = fract(alea.z + defile * (.75 + .5 * alea.w)), z = mix(9., -5., t), l = mix(1.2, 3.2, alea.w) * (.5 + .5 * force);
          float x = position.x + .5;
          vec4 a = modelViewMatrix * vec4(filet(z + x * l), 1.), b = modelViewMatrix * vec4(filet(z + x * l + .1), 1.);
          vec2 d = normalize(b.xy - a.xy + 1e-5);
          q = vec2(x, position.y * 2.);
          v = force * smoothstep(0., .15, t) * smoothstep(1., .75, t) * step(alea.y * .9 + .05, force * 1.15) * smoothstep(.6, 2.5, -a.z);
          a.xy += vec2(-d.y, d.x) * position.y * .034 * (.6 - .05 * a.z);
          gl_Position = projectionMatrix * a;
        }`,
      fragmentShader: 'varying float v; varying vec2 q; uniform vec3 couleur; void main() { gl_FragColor = vec4(mix(couleur, vec3(1.), .45) * 1.7 * v * (1. - abs(q.y)) * q.x * (1. - q.x) * 4., 1.); }',
    });
    this.maillage = new Mesh(g, this.mat);
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 5;
  }

  mettreAJour(force: number, vitesse: number, couleur: number | null, dt: number) {
    const u = this.mat.uniforms;
    u.force.value = amortir(u.force.value, force, 8, dt);
    u.defile.value = (u.defile.value + dt * vitesse * .034) % 1000;
    if (couleur !== null) this.couleur.setHex(couleur);
    this.maillage.visible = u.force.value > .02;
  }
}
