import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Vector3, type PerspectiveCamera } from 'three';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import { materiau } from '../monde/commun';
import { SEINE } from '../monde/piste';

/** Pluie fine, entièrement animée par le GPU, dans une boîte qui suit la caméra. */
export class Pluie {
  readonly maillage: Mesh;
  private readonly u = { centre: { value: new Vector3() }, chute: { value: new Vector3() }, trait: { value: new Vector3() }, force: { value: CONFIG.ambiance.pluie }, finesse: { value: 1 } };

  constructor(private readonly maximum: number) {
    const n = maximum;
    const g = new InstancedBufferGeometry(), plan = new PlaneGeometry(1, 1), r = hasard(66);
    g.index = plan.index;
    g.setAttribute('position', plan.attributes.position);
    g.setAttribute('graine', new InstancedBufferAttribute(Float32Array.from({ length: n * 3 }, r), 3));
    g.instanceCount = n;
    this.maillage = new Mesh(g, materiau({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2, uniforms: this.u,
      vertexShader: /* glsl */ `
        attribute vec3 graine; uniform vec3 centre, chute, trait; uniform float force, finesse, quai, abri; varying float a; varying vec3 c; varying vec2 q;
        void main() {
          const vec3 T = vec3(26., 11., 26.);
          vec3 p = mod(graine * T + chute - centre, T) - T * .5 + centre;
          p.y += 1.5;
          float yp = p.y - hauteur(p.xz);
          vec4 h = viewMatrix * vec4(p, 1.), b = viewMatrix * vec4(p - trait, 1.);
          vec2 d = normalize(h.xy / -h.z - b.xy / -b.z + 1e-5);
          vec4 m = mix(b, h, position.y + .5);
          float prof = max(-h.z, .1);
          // Épaisseur constante à l'écran : la pluie reste fine, sans scintiller au loin.
          m.xy += vec2(-d.y, d.x) * position.x * max(.0045, prof * .0011 * finesse);
          q = position.xy * 2.;
          vec3 L = lumiere(p.xz);
          c = vec3(.055, .070, .13) + L * .30 * smoothstep(-1., 6., yp);
          bool pont = quai > .5 && abs(p.z - ${SEINE.pont.toFixed(1)}) < ${SEINE.pontDemi.toFixed(1)} && p.x < 46. && p.y < 8.5;
          a = pont || abri > .99 || yp < 0. || h.z > -.6 || b.z > -.4 ? 0. : force * (1. - abri) * smoothstep(.6, 2.5, prof) * smoothstep(17., 9., prof);
          gl_Position = projectionMatrix * m;
          if (a <= 0.) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: 'varying float a; varying vec3 c; varying vec2 q; void main() { gl_FragColor = vec4(c * a * (1. - abs(q.x)) * (1. - q.y * q.y), 1.); }',
    }));
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 7;
  }

  /** Largeur minimale d’une goutte, en pixels de la définition pleine : sous un pixel calculé, elle se hacherait. */
  set finesse(k: number) { this.u.finesse.value = k; }
  set nombre(n: number) { (this.maillage.geometry as InstancedBufferGeometry).instanceCount = Math.min(n, this.maximum); }

  mettreAJour(camera: PerspectiveCamera, v: Pick<Vehicule, 'vitesse' | 'trajectoire'>, dt: number) {
    const u = this.u, T = [26, 11, 26], vent = 1.6;
    u.centre.value.copy(camera.position);
    const c = u.chute.value;
    c.x = (c.x + vent * dt) % T[0]; c.y = (c.y - 12 * dt) % T[1];
    // Traînée relative à la caméra : la pluie s'incline avec la vitesse, sans devenir un mur de traits.
    const f = 0.55 / (1 + Math.max(0, v.vitesse) * 0.035);
    u.trait.value.set((vent - Math.sin(v.trajectoire) * v.vitesse) * .035 * f, -12 * .035, (-Math.cos(v.trajectoire) * v.vitesse) * .035 * f);
  }
}
