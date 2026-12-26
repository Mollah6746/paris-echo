import { BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, Path, PlaneGeometry, Shape, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normaleBitume } from '../rendu/textures';
import { materiau, materiauObjet, type Source } from './commun';
import { colorer } from './geometrie';
import { SEINE } from './piste';
import type { Points } from './decor';

const { rive, autreRive, niveau, pont, pontDemi } = SEINE;
export const PENICHE = { x: -29, z: -34 };

/**
 * Eau : le reflet est calculé, pas rendu. Le rayon réfléchi est prolongé jusqu'au plan de la
 * rive d'en face, du pont ou de la péniche, où l'on évalue leurs lumières. Le relief des
 * vagues étire tout naturellement ces lumières en longues traînées.
 */
function eau(anisotropie: number) {
  const m = new Mesh(new PlaneGeometry(rive - autreRive, 1600).rotateX(-Math.PI / 2), materiau({
    uniforms: { vagues: { value: normaleBitume(anisotropie) } },
    vertexShader: 'varying vec3 vM; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.); vM = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      varying vec3 vM; varying float vD; uniform sampler2D vagues;
      vec3 quai(float z, float y) {
        // y : hauteur au-dessus de l'eau
        vec3 c = vec3(.030, .026, .040) * step(y, 24.);
        c += vec3(.050, .034, .030) * step(y, 5.);
        float f = fract(z / 22.) - .5;
        c += ambre * 5.5 * exp(-f * f * 900.) * exp(-pow((y - 7.6) / .9, 2.));
        c += ambre * .13 * exp(-abs(y - 3.5) * .4);
        vec2 k = vec2(floor(z / 2.6), floor(y / 3.2));
        float fen = step(.72, hash(vec3(k, 5.))) * step(.25, fract(z / 2.6)) * step(fract(z / 2.6), .7) * step(6., y) * step(y, 22.);
        return c + mix(ambre, vec3(1., .75, .5), hash(vec3(k, 8.))) * fen * .8;
      }
      void main() {
        vec3 V = normalize(vM - cameraPosition);
        float t = temps;
        vec2 a = texture2D(vagues, vM.xz * .021 + vec2(t * .010, t * .022)).rg - .502;
        vec2 b = texture2D(vagues, vM.zx * .057 + vec2(-t * .021, t * .013)).rg - .502;
        vec2 g = texture2D(vagues, vM.xz * .006 + vec2(0., t * .006)).rg - .502;
        vec2 r = (a + b * .7 + g * .6) * (.36 / (1. + vD * .013));
        vec3 N = normalize(vec3(r.x, 1., r.y)), R = reflect(V, N);
        R.y = abs(R.y);
        vec3 c = mix(vec3(.052, .036, .046), vec3(.014, .020, .052), smoothstep(0., .5, R.y));
        // Reflet voilé de la lune
        c += vec3(.55, .58, .66) * pow(max(dot(normalize(R), vec3(-.62, .34, .71)), 0.), 260.);
        float bord = R.x < 0. ? ${autreRive.toFixed(1)} : ${rive.toFixed(1)};
        float d = (bord - vM.x) / (abs(R.x) < 1e-3 ? 1e-3 : R.x);
        float y = R.y * d;
        if (d > 0. && y < 24.) c = quai(vM.z + R.z * d, y);
        // Pont
        float dp = ((R.z > 0. ? ${(pont - pontDemi).toFixed(1)} : ${(pont + pontDemi).toFixed(1)}) - vM.z) / (abs(R.z) < 1e-3 ? 1e-3 : R.z);
        if (dp > 0. && dp < d) {
          float x = vM.x + R.x * dp, h = R.y * dp;
          float p = abs(fract((x - ${rive.toFixed(1)}) / ${((rive - autreRive) / 4).toFixed(3)}) - .5) * 2.;
          float arche = 7.6 * sqrt(max(1. - p * p * 1.22, 0.));
          if (h > arche && h < 11.) {
            c = vec3(.070, .050, .044) + ambre * .22 * exp(-(h - arche) * .7);
            float l = fract(x / 14.3) - .5;
            c += ambre * 3. * exp(-l * l * 500.) * smoothstep(9.8, 10.4, h);
          }
        }
        // Hublots de la péniche
        float dq = (${PENICHE.x.toFixed(1)} + 2.4 - vM.x) / min(R.x, -1e-3);
        if (dq > 0.) {
          float z = vM.z + R.z * dq - ${PENICHE.z.toFixed(1)}, h = R.y * dq;
          if (abs(z) < 15. && h < 3.6) c = h < 1.3 ? vec3(.012, .014, .024) : mix(vec3(.015), ambre * 1.5, step(abs(fract(z / 1.6) - .5), .32) * step(h, 2.7) * step(abs(z + 2.), 9.));
        }
        float F = .06 + .94 * pow(1. - max(dot(-V, N), 0.), 4.);
        c = vec3(.004, .009, .020) + c * F * 1.15;
        gl_FragColor = vec4(brumer(c, vD * .8), 1.);
      }`,
  }));
  m.position.set((rive + autreRive) / 2, niveau, 0);
  m.renderOrder = -14;
  m.frustumCulled = false;
  return m;
}

/** Pont de pierre à arches ; la route passe dessous. */
function creerPont() {
  const f = new Shape();
  const x0 = autreRive - 16, x1 = 46;
  f.moveTo(x0, niveau - 1); f.lineTo(x1, niveau - 1); f.lineTo(x1, 8.5); f.lineTo(x0, 8.5); f.closePath();
  const arche = (a: number, b: number, bas: number, haut: number) => {
    const p = new Path(), c = (a + b) / 2, r = (b - a) / 2;
    p.moveTo(a, bas - .01);
    for (let i = 0; i <= 28; i++) { const t = Math.PI * (1 - i / 28); p.lineTo(c + Math.cos(t) * r, bas + Math.sin(t) * (haut - bas)); }
    p.closePath();
    f.holes.push(p);
  };
  arche(-13.6, 14.6, 0, 7.1);
  const n = 4, pas = (rive - autreRive) / n;
  for (let i = 0; i < n; i++) arche(autreRive + i * pas + 1.7, autreRive + (i + 1) * pas - 1.7, niveau, 6.2);
  const corps = new ExtrudeGeometry(f, { depth: pontDemi * 2, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, pont - pontDemi);
  const pieces: BufferGeometry[] = [corps];
  for (const s of [1, -1]) {
    const z = pont + s * pontDemi;
    pieces.push(new BoxGeometry(x1 - x0, .42, .5).translate((x0 + x1) / 2, 8.45, z + s * .18));
    pieces.push(new BoxGeometry(x1 - x0, .16, .42).translate((x0 + x1) / 2, 9.72, z));
    for (let x = x0; x < x1; x += 14.3) pieces.push(new BoxGeometry(1.5, 1.2, .5).translate(x, 9.1, z));
    // Avant-becs et médaillons au droit des piles
    for (let i = 0; i <= n; i++) pieces.push(new BoxGeometry(2.6, 7.2, 1.1).translate(rive - i * pas, 1.7, z + s * .3));
  }
  const g = mergeGeometries(pieces.map((p) => { const q = p.index ? p.toNonIndexed() : p; q.deleteAttribute('uv'); return q; }))!;
  const lampes: BufferGeometry[] = [];
  for (let x = x0 + 11.1; x < 30; x += 14.3) for (const s of [1, -1]) {
    const z = pont + s * pontDemi;
    lampes.push(colorer(new CylinderGeometry(.05, .08, 1.5, 7).translate(x, 10.4, z), 0x232836), colorer(new SphereGeometry(.2, 10, 8).translate(x, 11.25, z), 0xffa850, 5));
  }
  const m = new Mesh(g, materiau({
    vertexShader: 'varying vec3 vM, vN; varying float vD; void main() { vM = position; vN = normal; vec4 m = viewMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      varying vec3 vM, vN; varying float vD;
      void main() {
        // Le sol n'écrit pas de profondeur : on retire ce qui est enterré côté route.
        if (vM.y < 0. && vM.x > -24.) discard;
        // Appareil de pierre de taille
        float u = abs(vN.x) > .7 || abs(vN.y) > .3 ? vM.z : vM.x;
        float r = floor(vM.y / .62), k = floor(u / 1.5 + .5 * mod(r, 2.));
        vec2 j = vec2(abs(fract(u / 1.5 + .5 * mod(r, 2.)) - .5) * 1.5, abs(fract(vM.y / .62) - .5) * .62);
        float joint = max(smoothstep(.715, .74, j.x), smoothstep(.28, .305, j.y)) * clamp(1.4 - vD * .02, 0., 1.);
        vec3 pierre = vec3(.23, .205, .20) * (.78 + .4 * hash(vec3(k, r, 2.))) * (1. - .45 * joint);
        vec3 L = lumiere(vM.xz) * .28 * exp(-max(vM.y, 0.) * .12) + vec3(.045, .050, .095) * (.7 + .3 * vN.y);
        // Projecteurs au pied des arches et sous la voûte
        float face = step(.7, abs(vN.z));
        L += ambre * (face * .95 * exp(-max(vM.y - .3, 0.) * .26) + (1. - face) * step(vN.y, .3) * (.55 + .5 * smoothstep(3., 7., vM.y)));
        L += ambre * .30 * face * smoothstep(7.6, 8.4, vM.y);
        vec3 c = pierre * L;
        // Balustrade ajourée, suggérée
        if (face > .5 && vM.y > 8.65 && vM.y < 9.64) c *= .30 + .7 * step(.42, abs(fract(vM.x / .42) - .5) * 2.);
        // Ligne lumineuse à la naissance du tablier
        c += cyan * .9 * face * (1. - smoothstep(.03, .05, abs(vM.y - 8.18)));
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  }));
  m.frustumCulled = false;
  m.add(new Mesh(mergeGeometries(lampes)!, materiauObjet()));
  return m;
}

function creerPeniche() {
  const coque = new Shape();
  coque.moveTo(-17, 0); coque.quadraticCurveTo(-17, 2.4, -13, 2.5); coque.lineTo(12, 2.5); coque.quadraticCurveTo(17.5, 2.2, 19, 0); coque.quadraticCurveTo(17.5, -2.2, 12, -2.5); coque.lineTo(-13, -2.5); coque.quadraticCurveTo(-17, -2.4, -17, 0);
  const c = (g: BufferGeometry, t: number, e = 0) => colorer(g, t, e);
  const pieces = [
    c(new ExtrudeGeometry(coque, { depth: 1.5, bevelEnabled: false }).rotateX(-Math.PI / 2), 0x16203c),
    c(new BoxGeometry(24, .12, 5.1).translate(-1, 1.5, 0), 0x8f8576),
    c(new BoxGeometry(18, 1.5, 3.8).translate(-3, 2.3, 0), 0x2a2238),
    c(new BoxGeometry(19, .14, 4.4).translate(-3, 3.1, 0), 0x20263c),
    c(new BoxGeometry(3.4, 2.0, 3.0).translate(8.8, 2.6, 0), 0x3a3040),
    c(new BoxGeometry(3.0, .7, 3.06).translate(8.8, 2.95, 0), 0xffb060, 1.1),
  ];
  for (let i = 0; i < 11; i++) pieces.push(c(new BoxGeometry(1.0, .72, 3.86).translate(-11 + i * 1.6, 2.35, 0), 0xffa850, i % 4 === 2 ? .3 : 1.5));
  // Guirlande
  const fil = new CatmullRomCurve3([new Vector3(-13, 3.6, 0), new Vector3(-8, 4.0, 0), new Vector3(-3, 3.7, 0), new Vector3(2, 4.1, 0), new Vector3(9, 4.6, 0)]);
  for (let i = 0; i <= 26; i++) { const p = fil.getPoint(i / 26); pieces.push(c(new BoxGeometry(.09, .09, .09).translate(p.x, p.y, p.z), i % 3 ? 0xffc070 : 0xff50b0, 5)); }
  const m = new Mesh(mergeGeometries(pieces)!, materiauObjet());
  m.position.set(PENICHE.x, niveau + .1, PENICHE.z);
  m.rotation.y = Math.PI / 2;
  return m;
}

/** Ajoute le fleuve et remplit les listes de lumières du décor. */
export function creerSeine(anisotropie: number, points: Points, sources: Source[]) {
  const g = new Group();
  g.add(eau(anisotropie), creerPont(), creerPeniche());
  // Murs de quai, bordure et bollards
  const mats: BufferGeometry[] = [];
  mats.push(colorer(new BoxGeometry(.5, .34, 1600).translate(rive + .1, .17, 0), 0x3d3f4c));
  g.add(new Mesh(mergeGeometries(mats)!, materiauObjet()));
  // Quai d'en face : pierre éclairée par une flaque de lumière sous chaque lanterne
  g.add(new Mesh(new BoxGeometry(.6, 5.5, 1600).translate(autreRive - .2, .4, 0), materiau({
    vertexShader: 'varying vec3 vM; varying float vD; void main() { vM = position; vec4 m = viewMatrix * vec4(position, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: /* glsl */ `
      varying vec3 vM; varying float vD;
      void main() {
        float lampe = pow(.5 - .5 * cos(vM.z * 6.28318 / 22.), 2.) * smoothstep(-3.5, 3.2, vM.y);
        float rang = floor(vM.y / .7), bloc = hash(vec3(floor(vM.z / 1.8 + .5 * mod(rang, 2.)), rang, 3.));
        vec3 c = vec3(.105, .098, .100) * (.8 + .35 * bloc) * (vec3(.10, .11, .20) + vec3(1.5, .78, .30) * lampe);
        c *= mix(.45, 1., smoothstep(-1.6, -.4, vM.y));
        c += vec3(.10, .055, .025) * smoothstep(2.85, 3.0, vM.y) * (.3 + lampe);
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  })));
  const b = colorer(mergeGeometries([new BoxGeometry(.24, .75, .24).translate(0, .52, 0), new BoxGeometry(.34, .1, .34).translate(0, .92, 0)])!, 0x20232e);
  const n = 90, bornes = new InstancedMesh(b, materiauObjet(), n);
  for (let i = 0; i < n; i++) bornes.setMatrixAt(i, new Matrix4().makeTranslation(rive + .35, 0, -170 + i * 4));
  bornes.frustumCulled = false;
  g.add(bornes);

  const a = new Color(0xffa04a);
  for (let z = -440; z < 440; z += 22) points.push({ p: new Vector3(autreRive + 1, 6, z + 11), c: a, t: 1.15, reflet: false });
  for (let x = autreRive - 21; x < 14; x += 14.3) for (const s of [1, -1]) points.push({ p: new Vector3(x + 16.1, 11.25, pont + s * pontDemi), c: a, t: .75, reflet: false });
  for (const x of [-9, 0, 9]) sources.push({ x, z: pont, couleur: a, force: 1.7, hauteur: 5 });
  // Appliques sous la voûte
  for (const x of [-7.4, 7.4]) for (const z of [-4.5, 0, 4.5]) points.push({ p: new Vector3(x, 5.0, pont + z), c: a, t: .42, reflet: true });
  return g;
}
