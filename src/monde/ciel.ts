import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type WebGLRenderer } from 'three';
import { CONFIG } from '../config';

export function creerCiel() {
  const m = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false,
    uniforms: { nuit: { value: new Color(CONFIG.palette.nuit) }, brume: { value: new Color(CONFIG.palette.brume) } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform vec3 nuit, brume;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float b(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main() {
        vec3 r = normalize(d);
        float y = max(r.y, 0.);
        vec3 c = mix(brume, nuit * .55, smoothstep(0., .42, y));
        // Lueur ambrée de la ville sous les nuages
        c += vec3(.16, .062, .035) * exp(-y * 9.) * (.55 + .45 * b(vec2(atan(r.x, r.z) * 3., 2.)));
        vec2 q = r.xz / (y + .16);
        float n = b(q * 1.3) * .55 + b(q * 2.9 + 7.) * .3 + b(q * 6.1) * .15;
        c += vec3(.030, .030, .062) * smoothstep(.42, .85, n) * smoothstep(.02, .22, y);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const ciel = new Mesh(new SphereGeometry(100, 32, 24), m);
  ciel.frustumCulled = false;
  ciel.renderOrder = -20;
  return ciel;
}

/** Petite scène de studio, vue seulement dans les reflets de carrosserie. */
export function creerReflets(rendu: WebGLRenderer) {
  const s = new Scene();
  s.background = new Color(0x050a1c);
  const panneau = (couleur: number, force: number, l: number, h: number, p: number, x: number, y: number, z: number) => {
    const m = new Mesh(new BoxGeometry(l, h, p), new MeshBasicMaterial({ color: new Color(couleur).multiplyScalar(force) }));
    m.position.set(x, y, z);
    s.add(m);
  };
  panneau(0x1b2f6e, 1.3, 60, .5, 60, 0, 22, 0);
  panneau(0x02040a, 1, 60, .5, 60, 0, -3, 0);
  for (let i = -3; i <= 3; i++) {
    panneau(CONFIG.palette.ambre, 9, .7, .5, 2.6, 9, 8, i * 7);
    panneau(CONFIG.palette.ambre, 9, .7, .5, 2.6, -9, 8, i * 7 + 3.5);
  }
  panneau(CONFIG.palette.cyan, 2.2, .3, .5, 40, 14, 1.2, 0);
  panneau(CONFIG.palette.magenta, 2.2, .3, .5, 40, -14, 1.2, 0);
  panneau(0x5f7fd0, 1.1, 40, 7, .3, 0, 5, -24);
  panneau(0x5f7fd0, .8, 40, 5, .3, 0, 5, 24);
  const g = new PMREMGenerator(rendu);
  const t = g.fromScene(s, 0.02, 0.1, 100).texture;
  g.dispose();
  return t;
}
