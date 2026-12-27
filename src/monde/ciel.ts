import { BackSide, BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, HalfFloatType, LinearFilter, Mesh, MeshBasicMaterial, OrthographicCamera, PMREMGenerator, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Scene, ShaderMaterial, SphereGeometry, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';

/** 1 quand la vraie tour est dans le décor : celle de l'horizon s'efface. */
export const FOND = { sansTour: { value: 0 } };

/** Silhouette de Paris : toits, cheminées, dômes et tours inventées ou stylisées, noyés dans la brume. */
function silhouettes(anisotropie: number) {
  const L = 4096, H = 512, sol = 500;
  const c = document.createElement('canvas');
  c.width = L; c.height = H;
  const x = c.getContext('2d')!, r = hasard(12);
  const rangee = (couleur: string, base: number, var_: number, fenetres: number) => {
    for (let px = -40; px < L;) {
      const l = 40 + r() * 80, h = base + r() * var_;
      x.fillStyle = couleur;
      // Comble en trapèze, puis cheminées
      x.beginPath(); x.moveTo(px, sol); x.lineTo(px, sol - h); x.lineTo(px + 7, sol - h - 20); x.lineTo(px + l - 7, sol - h - 20); x.lineTo(px + l, sol - h); x.lineTo(px + l, sol); x.fill();
      for (let k = 0; k < 3; k++) if (r() < .7) x.fillRect(px + 8 + r() * (l - 24), sol - h - 31 - r() * 5, 7 + r() * 7, 18);
      for (let fy = sol - h + 6; fy < sol - 12; fy += 13) for (let fx = px + 7; fx < px + l - 7; fx += 11) if (r() < fenetres) {
        x.fillStyle = `rgba(255,${165 + r() * 40},${85 + r() * 50},${.25 + r() * .5})`;
        x.fillRect(fx, fy, 4, 6);
      }
      px += l;
    }
  };
  const brume = (a: number) => {
    const g = x.createLinearGradient(0, sol - 230, 0, sol);
    g.addColorStop(0, 'rgba(46,50,92,0)'); g.addColorStop(1, `rgba(70,58,92,${a})`);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = g; x.fillRect(0, 0, L, H); x.globalCompositeOperation = 'source-over';
  };
  const dome = (cx: number, h: number, l: number) => {
    x.fillRect(cx - l * .5, sol - h * .5, l, h * .5);
    x.beginPath(); x.ellipse(cx, sol - h * .5, l * .36, h * .36, 0, Math.PI, 0); x.fill();
    x.fillRect(cx - l * .07, sol - h * .97, l * .14, h * .15);
    x.fillRect(cx - 1.5, sol - h * 1.08, 3, h * .14);
  };
  const lointain = '#1b1930';
  x.fillStyle = lointain; x.strokeStyle = lointain;
  // Tour de fer en treillis
  {
    const cx = 2150, h = 385;
    const demi = (t: number) => 5 + 74 * Math.pow(1 - t, 2.6);
    for (const s of [1, -1]) {
      x.beginPath();
      for (let i = 0; i <= 30; i++) x.lineTo(cx + s * demi(i / 30), sol - h * i / 30);
      for (let i = 30; i >= 0; i--) x.lineTo(cx + s * Math.max(0, demi(i / 30) * (i > 11 ? .25 : .62)), sol - h * i / 30);
      x.fill();
    }
    x.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const a = i / 24, b = (i + 1) / 24;
      x.beginPath(); x.moveTo(cx - demi(a), sol - h * a); x.lineTo(cx + demi(b), sol - h * b); x.moveTo(cx + demi(a), sol - h * a); x.lineTo(cx - demi(b), sol - h * b); x.stroke();
    }
    for (const [t, l] of [[.2, 58], [.42, 32], [.93, 9]]) x.fillRect(cx - l, sol - h * t, l * 2, 8);
    x.fillRect(cx - 1.5, sol - h - 26, 3, 30);
  }
  // Balise et étages de la tour, à peine éclairés
  for (const [y, l] of [[405, 2.5], [160, 26], [78, 48]]) { x.fillStyle = 'rgba(255,170,90,.55)'; x.fillRect(2150 - l, sol - y, l * 2, 3); }
  x.fillStyle = lointain;
  // Dômes, tours jumelles, colonne
  dome(1500, 235, 120); dome(1420, 165, 52); dome(1582, 165, 52);
  dome(3300, 215, 105); dome(520, 200, 90);
  for (const d of [0, 78]) { x.fillRect(2720 + d, sol - 205, 44, 205); for (let k = 0; k < 4; k++) x.fillRect(2720 + d + k * 12.5, sol - 214, 6, 10); }
  x.beginPath(); x.moveTo(2795, sol - 130); x.lineTo(2803, sol - 262); x.lineTo(2811, sol - 130); x.fill();
  x.fillRect(3900, sol - 190, 12, 190); x.fillRect(3893, sol - 196, 26, 9);
  brume(.5);
  rangee('#1f1d35', 62, 40, .05);
  brume(.55);
  rangee('#14142a', 34, 34, .16);
  brume(.30);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.wrapS = RepeatWrapping; t.anisotropy = anisotropie;
  return t;
}

/** Le ciel complet (nuages, lune voilée) est calculé une seule fois, puis lu comme une image. */
export function creerCiel(rendu: WebGLRenderer, anisotropie: number) {
  const cible = new WebGLRenderTarget(2048, 512, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  cible.texture.wrapS = RepeatWrapping;
  const peinture = new ShaderMaterial({
    depthTest: false,
    uniforms: { nuit: { value: new Color(CONFIG.palette.nuit) }, brume: { value: new Color(CONFIG.palette.brume) } },
    vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 q; uniform vec3 nuit, brume;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float b(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * b(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
      void main() {
        float az = q.x * 6.28318, el = q.y * q.y * 1.5708;
        vec3 r = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
        float y = r.y;
        // Lune au-dessus du fleuve
        vec3 lune = normalize(vec3(-.62, .34, .71));
        float ml = dot(r, lune), md = acos(clamp(ml, -1., 1.));
        // Nappe nuageuse vue en perspective
        vec2 p = r.xz / (y + .13) * .85;
        vec2 tors = vec2(fbm(p * .7 + 3.), fbm(p * .7 + 9.)) * 1.7;
        float n = fbm(p * vec2(1., 1.35) + tors), detail = fbm(p * 3.4 + tors * 1.5);
        float d = smoothstep(.38, .78, n * .78 + detail * .24);
        // Relief : différence de densité vers la lumière de la ville (le bas)
        float relief = clamp((n - fbm((p + normalize(p + 1e-3) * .22) * vec2(1., 1.35) + tors)) * 3.2 + .5, 0., 1.);
        vec3 c = mix(brume * .9, nuit * .5, smoothstep(0., .5, y));
        c += vec3(.085, .10, .16) * exp(-md * 3.2) * .55;
        float ville = exp(-y * 3.4);
        vec3 nuage = mix(vec3(.013, .016, .040), vec3(.150, .070, .058), ville * (.35 + .65 * relief));
        nuage += vec3(.030, .032, .075) * relief + vec3(.20, .23, .32) * exp(-md * 5.) * (1. - d * .55) * relief;
        c = mix(c, nuage, d * smoothstep(.0, .10, y) * .95);
        float disque = smoothstep(.0275, .0235, md);
        // Bancs de nuages effilés devant la lune
        float voile = smoothstep(.30, .62, fbm(vec2(az * 7. + y * 6., y * 34.) + 2.));
        float mers = .72 + .4 * b(vec2(dot(r, vec3(.71, 0., .62)), y) * 60.);
        c += vec3(.55, .56, .58) * disque * mers * (1. - .80 * voile);
        c += vec3(.22, .24, .32) * exp(-md * 10.) * (1. - .35 * voile);
        c += vec3(.135, .056, .036) * exp(-y * 8.) * (.6 + .4 * b(vec2(az * 2.5, 2.)));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), peinture);
  quad.frustumCulled = false;
  rendu.setRenderTarget(cible);
  rendu.render(new Scene().add(quad), new OrthographicCamera());
  rendu.setRenderTarget(null);
  peinture.dispose();

  const g = new Group();
  const sommet = 'varying vec3 d; varying vec2 q; void main() { d = position; q = uv; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position.z = gl_Position.w * .99999; }';
  const voute = new Mesh(new SphereGeometry(100, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2 + .004), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: { t: { value: cible.texture } }, vertexShader: sommet,
    fragmentShader: /* glsl */ `
      varying vec3 d; varying vec2 q; uniform sampler2D t;
      void main() {
        vec3 r = normalize(d);
        vec2 p = vec2(atan(r.x, r.z) / 6.28318, sqrt(max(asin(clamp(r.y, 0., 1.)) / 1.5708, 0.)));
        gl_FragColor = vec4(textureLod(t, vec2(fract(p.x + 1.), p.y), 0.).rgb, 1.);
      }`,
  }));
  // Peints en dernier : seuls les pixels encore vides sont calculés.
  voute.renderOrder = .4;
  const ville = new Mesh(new CylinderGeometry(100, 100, 36, 64, 1, true), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: { t: { value: silhouettes(anisotropie) }, ciel: { value: cible.texture }, ...FOND },
    vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (position + vec3(0., 17.6, 0.)), 1.); gl_Position.z = gl_Position.w * .99998; }',
    fragmentShader: 'varying vec2 q; uniform sampler2D t; uniform float sansTour; void main() { float x = fract(q.x * 2. - .361); if (sansTour > .5 && abs(x - .5249) < .021) x += .062; vec4 c = textureGrad(t, vec2(x, q.y), dFdx(vec2(q.x * 2., q.y)), dFdy(vec2(q.x * 2., q.y))); if (c.a < .4) discard; gl_FragColor = vec4(c.rgb * .85, 1.); }',
  }));
  ville.renderOrder = .3;
  voute.frustumCulled = ville.frustumCulled = false;
  g.add(voute, ville);
  return g;
}

/**
 * Studio vu seulement dans la peinture. Des rampes continues, parallèles à la voiture,
 * donnent des reflets étirés le long de la carrosserie ; aucune source ronde.
 */
export function creerReflets(rendu: WebGLRenderer) {
  const s = new Scene();
  s.background = new Color(0x1c2340);
  const panneau = (couleur: number, force: number, l: number, h: number, p: number, x: number, y: number, z: number) => {
    const m = new Mesh(new BoxGeometry(l, h, p), new MeshBasicMaterial({ color: new Color(couleur).multiplyScalar(force) }));
    m.position.set(x, y, z);
    s.add(m);
  };
  panneau(0x02040a, 1, 60, .5, 60, 0, -3, 0);
  panneau(0x2c3766, 1, 60, .5, 60, 0, 24, 0);
  for (const c of [1, -1]) {
    panneau(CONFIG.palette.ambre, 2.6, .5, 1.1, 46, 11 * c, 5.2, 0);
    panneau(0x5a5064, 1.0, .5, 9, 52, 15 * c, 6, 0);
    panneau(c > 0 ? CONFIG.palette.cyan : CONFIG.palette.magenta, 1.3, .3, .45, 46, 12 * c, .9, 0);
  }
  panneau(0x4a5078, .9, 40, 7, .3, 0, 5, -25);
  panneau(0x4a5078, .8, 40, 5, .3, 0, 4, 25);
  const g = new PMREMGenerator(rendu);
  const t = g.fromScene(s, 0.015, 0.1, 100).texture;
  g.dispose();
  return t;
}
