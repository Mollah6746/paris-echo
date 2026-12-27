import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { CONFIG } from '../config';
import { SOL, materiau } from '../monde/commun';
import { bouffee } from '../rendu/textures';

/** Fumée de pneus : grise et froide, éclairée par les néons près du sol. */
export class Fumee {
  readonly maillage: Mesh;
  private readonly n = 380;
  private readonly teinte = new Float32Array(this.n * 3);
  readonly neon: Color;
  private readonly pos = new Float32Array(this.n * 4);
  private readonly etat = new Float32Array(this.n * 3);
  private readonly vit = new Float32Array(this.n * 3);
  private readonly vie = new Float32Array(this.n).fill(9);
  private readonly duree = new Float32Array(this.n).fill(1);
  private suivant = 0;
  private readonly geo = new InstancedBufferGeometry();

  constructor(neon: number, brume = false) {
    const plan = new PlaneGeometry(1, 1);
    this.geo.index = plan.index;
    this.geo.setAttribute('position', plan.attributes.position);
    this.geo.setAttribute('place', new InstancedBufferAttribute(this.pos, 4).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('etat', new InstancedBufferAttribute(this.etat, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('teinte', new InstancedBufferAttribute(this.teinte, 3).setUsage(DynamicDrawUsage));
    this.neon = new Color(neon);
    this.geo.instanceCount = this.n;
    this.maillage = new Mesh(this.geo, materiau({
      transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: { t: { value: bouffee() } },
      vertexShader: /* glsl */ `
        attribute vec4 place; attribute vec3 etat, teinte; varying vec2 q; varying float a, age, haut; varying vec3 neon;
        void main() {
          a = etat.x; age = etat.y; neon = teinte;
          float c = cos(etat.z), s = sin(etat.z);
          vec2 p = mat2(c, s, -s, c) * position.xy;
          q = position.xy + .5; haut = place.y - hauteur(place.xz) + p.y * place.w;
          vec4 m = viewMatrix * vec4(place.xyz, 1.);
          a *= smoothstep(.8, 3.2, -m.z);
          m.xy += p * place.w;
          gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 q; varying float a, age, haut; uniform sampler2D t; varying vec3 neon;
        void main() {
          float d = texture2D(t, q).r * a;
          if (d < .004) discard;
          float pres = exp(-max(haut, 0.) * 1.5) * (1. - age * .7);
          vec3 c = ${brume ? 'vec3(.20, .22, .30) + neon * pres * .22 + vec3(.13, .066, .024)' : 'vec3(.17, .19, .27) + neon * pres * .6 + vec3(.20, .10, .035) * smoothstep(.4, 2.6, haut)'};
          gl_FragColor = vec4(c, d);
        }`,
    }));
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 4;
  }

  emettre(p: Vector3, vx: number, vz: number, force: number, couleur: Color = this.neon) {
    const i = this.suivant = (this.suivant + 1) % this.n, r = Math.random;
    this.pos.set([p.x + (r() - .5) * .3, p.y + .14 + r() * .12, p.z + (r() - .5) * .3, .5 + r() * .3], i * 4);
    this.vit.set([vx + (r() - .5) * 2.2, .55 + r() * .9, vz + (r() - .5) * 2.2], i * 3);
    this.vie[i] = 0;
    this.duree[i] = .75 + r() * .65;
    this.etat[i * 3 + 2] = r() * 6.28;
    this.etat[i * 3] = force;
    this.forces[i] = force;
    this.teinte.set([couleur.r, couleur.g, couleur.b], i * 3);
  }
  private readonly forces = new Float32Array(this.n);

  mettreAJour(dt: number) {
    const f = Math.exp(-2.1 * dt);
    let vivants = 0;
    for (let i = 0; i < this.n; i++) {
      this.vie[i] += dt;
      const t = this.vie[i] / this.duree[i];
      if (t >= 1) { this.etat[i * 3] = 0; this.pos[i * 4 + 3] = 0; continue; }
      vivants++;
      for (let k = 0; k < 3; k++) { this.pos[i * 4 + k] += this.vit[i * 3 + k] * dt; this.vit[i * 3 + k] *= f; }
      this.pos[i * 4 + 3] += (3.6 - 2 * t) * dt;
      this.etat[i * 3] = this.forces[i] * Math.min(1, t * 9) * (1 - t) ** 1.5;
      this.etat[i * 3 + 1] = t;
      this.etat[i * 3 + 2] += dt * (i % 2 ? .5 : -.5);
    }
    this.maillage.visible = vivants > 0;
    if (vivants) this.geo.attributes.place.needsUpdate = this.geo.attributes.etat.needsUpdate = this.geo.attributes.teinte.needsUpdate = true;
  }
}

/** Étincelles et gouttes : traits étirés dans le sens de leur vitesse. */
export class Traits {
  readonly maillage: Mesh;
  private readonly n = 220;
  private readonly pos = new Float32Array(this.n * 3);
  private readonly vit = new Float32Array(this.n * 3);
  private readonly vie = new Float32Array(this.n);
  private suivant = 0;
  private readonly geo = new InstancedBufferGeometry();

  constructor(chaud: string, froid: string, largeur: number, trainee: number, private readonly gravite: number, private readonly declin: number) {
    const plan = new PlaneGeometry(1, 1);
    this.geo.index = plan.index;
    this.geo.setAttribute('position', plan.attributes.position);
    this.geo.setAttribute('place', new InstancedBufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('vitesse', new InstancedBufferAttribute(this.vit, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('vie', new InstancedBufferAttribute(this.vie, 1).setUsage(DynamicDrawUsage));
    this.geo.instanceCount = this.n;
    this.maillage = new Mesh(this.geo, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 place, vitesse; attribute float vie; varying float v; varying vec2 q;
        void main() {
          v = vie; q = position.xy * 2.;
          vec4 a = viewMatrix * vec4(place, 1.), b = viewMatrix * vec4(place - vitesse * ${trainee}, 1.);
          vec2 d = normalize(a.xy - b.xy + 1e-5);
          vec4 p = mix(b, a, position.x + .5);
          p.xy += vec2(-d.y, d.x) * position.y * ${largeur} * step(.001, vie);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `varying float v; varying vec2 q; void main() { gl_FragColor = vec4(mix(${froid}, ${chaud}, v) * v * (1. - abs(q.y)) * smoothstep(-1., .6, q.x), 1.); }`,
    }));
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 5;
  }

  emettre(p: Vector3, vx: number, vy: number, vz: number, dispersion: number) {
    const i = this.suivant = (this.suivant + 1) % this.n, r = () => (Math.random() - .5) * dispersion;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vit.set([vx + r(), vy + Math.abs(r()) * .6, vz + r()], i * 3);
    this.vie[i] = .7 + Math.random() * .3;
  }

  mettreAJour(dt: number) {
    let vivants = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.vie[i] <= 0) continue;
      vivants++;
      this.vie[i] = Math.max(0, this.vie[i] - dt * this.declin);
      this.vit[i * 3 + 1] -= this.gravite * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vit[i * 3 + k] * dt;
      if (this.vit[i * 3 + 1] > 0) continue;
      const sol = SOL.hauteur(this.pos[i * 3], this.pos[i * 3 + 2]) + .03;
      if (this.pos[i * 3 + 1] < sol) { this.pos[i * 3 + 1] = sol; this.vit[i * 3 + 1] *= -.45; }
    }
    this.maillage.visible = vivants > 0;
    if (vivants) for (const a of ['place', 'vitesse', 'vie']) this.geo.attributes[a].needsUpdate = true;
  }
}

/** Traces de pneus : néon à la naissance, puis gomme sombre qui s'efface. */
export class Traces {
  readonly maillage: Mesh;
  private readonly n = 1400;
  private readonly pos = new Float32Array(this.n * 12);
  private readonly date = new Float32Array(this.n * 8);
  private readonly geo = new BufferGeometry();
  private readonly derniers: (null | { x: number; y: number; z: number; gx: number; gz: number; dx: number; dz: number })[] = [null, null, null, null];
  private suivant = 0;
  private readonly mat: ShaderMaterial;
  temps = 0;

  get neon(): Color { return this.mat.uniforms.neon.value; }

  constructor(neon: number) {
    this.date.fill(-99);
    const idx = new Uint32Array(this.n * 6);
    for (let i = 0; i < this.n; i++) idx.set([0, 2, 1, 1, 2, 3].map((k) => k + i * 4), i * 6);
    this.geo.setIndex(new BufferAttribute(idx, 1));
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute('date', new BufferAttribute(this.date, 2).setUsage(DynamicDrawUsage));
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: DoubleSide,
      uniforms: { temps: { value: 0 }, neon: { value: new Color(neon) }, k: { value: CONFIG.ambiance.densiteBrume } },
      vertexShader: 'attribute vec2 date; varying vec2 v; varying float d; void main() { v = date; vec4 m = viewMatrix * vec4(position, 1.); d = -m.z; gl_Position = projectionMatrix * m; }',
      fragmentShader: /* glsl */ `
        varying vec2 v; varying float d; uniform float temps, k; uniform vec3 neon;
        void main() {
          float age = temps - v.x, b = 1. - v.y * v.y;
          float a = smoothstep(14., 3., age) * b * exp(-d * k);
          gl_FragColor = vec4(neon * .11 * exp(-age * 1.9) * b, a * .72);
        }`,
    });
    this.maillage = new Mesh(this.geo, this.mat);
    this.maillage.frustumCulled = false;
    this.maillage.renderOrder = 1;
  }

  poser(roue: number, p: Vector3, actif: boolean, largeur = .09) {
    const d = this.derniers[roue];
    if (!actif) { this.derniers[roue] = null; return; }
    if (!d) { this.derniers[roue] = { x: p.x, y: p.y - .015, z: p.z, gx: 0, gz: 0, dx: 0, dz: 0 }; return; }
    const vx = p.x - d.x, vz = p.z - d.z, l = Math.hypot(vx, vz);
    if (l < .3) return;
    const nx = (vz / l) * largeur, nz = (-vx / l) * largeur;
    const g = { x: p.x + nx, z: p.z + nz }, e = { x: p.x - nx, z: p.z - nz };
    if (l < 4 && (d.gx || d.dx)) {
      const i = this.suivant = (this.suivant + 1) % this.n;
      this.pos.set([d.gx, d.y, d.gz, d.dx, d.y, d.dz, g.x, p.y - .015, g.z, e.x, p.y - .015, e.z], i * 12);
      const t = this.temps;
      this.date.set([t, -1, t, 1, t, -1, t, 1], i * 8);
      (this.geo.attributes.position as BufferAttribute).addUpdateRange(i * 12, 12);
      (this.geo.attributes.date as BufferAttribute).addUpdateRange(i * 8, 8);
      this.geo.attributes.position.needsUpdate = this.geo.attributes.date.needsUpdate = true;
    }
    this.derniers[roue] = { x: p.x, y: p.y - .015, z: p.z, gx: g.x, gz: g.z, dx: e.x, dz: e.z };
  }

  mettreAJour(dt: number) {
    this.temps += dt;
    this.mat.uniforms.temps.value = this.temps;
  }
}
