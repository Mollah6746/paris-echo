import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3, BoxGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { COMMERCES, DRAPEAUX, atlasDrapeaux, atlasEnseignes } from '../rendu/textures';
import { materiau, materiauObjet, type Source } from './commun';
import type { Points } from './decor';
import { colorer } from './geometrie';
import { Semis } from './semis';

export const LARGEUR_BOUTIQUE = 4.7;
export interface Boutique { p: Vector3; angle: number; type: number; ouverte: boolean; graine: number }

const Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1);

/** Devantures : l'intérieur est une pièce fictive, calculée par lancer de rayon dans le shader. */
function materiauDevanture(anisotropie: number) {
  return materiau({
    uniforms: { enseignes: { value: atlasEnseignes(anisotropie) } },
    vertexShader: /* glsl */ `
      attribute vec4 boutique; varying vec3 vP, vR; varying vec4 vB; varying float vD; varying vec3 vL;
      void main() {
        vP = position; vB = boutique;
        vec4 w = instanceMatrix * vec4(position, 1.);
        vL = lumiere(w.xz);
        w.y += hauteur(instanceMatrix[3].xz);
        vR = (w.xyz - cameraPosition) * mat3(instanceMatrix);
        vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m;
      }`,
    // boutique = (type, ouverte, graine, genre)
    fragmentShader: /* glsl */ `
      varying vec3 vP, vR, vL; varying vec4 vB; varying float vD; uniform sampler2D enseignes;
      vec3 teinte(float t) {
        float m = mod(t, 12.);
        return m == 2. || m == 5. || m == 9. ? magenta : (m == 3. || m == 6. || m == 8. || m == 11.) ? cyan : ambre;
      }
      vec3 interieur(vec3 o, vec3 d, float genre, float graine, vec3 neon) {
        const vec3 S = vec3(2.35, 3.05, 4.2);
        vec3 inv = 1. / (abs(d) + 1e-4);
        float tx = (d.x > 0. ? S.x - o.x : S.x + o.x) * inv.x;
        float ty = (d.y > 0. ? S.y - o.y : o.y) * inv.y;
        float tz = S.z * inv.z, t = min(tx, min(ty, tz));
        vec3 h = o + d * t;
        vec3 chaud = genre == 2. ? mix(magenta, ambre, .35) : mix(ambre, vec3(1., .82, .6), .45);
        chaud = mix(chaud, neon, .16);
        float prof = 1. / (1. + .10 * t * t);
        vec3 c;
        if (t == tz) {
          c = chaud * .34;
          if (genre == 1.) {
            // Rayonnages garnis
            vec2 e = vec2(h.x / .26, h.y / .50);
            float r = hash(vec3(floor(e), graine));
            float obj = step(abs(fract(e.x) - .5), .36) * step(fract(e.y), .38 + .4 * r);
            c = chaud * mix(.16, .30 + .75 * r, obj) * (.55 + .7 * fract(e.y));
            c = mix(c, neon * .5, obj * step(.86, hash(vec3(floor(e), graine + 3.))));
          } else if (genre == 2.) {
            // Affiches rétroéclairées
            vec2 e = vec2(h.x / 1.55 + .5, h.y - .8);
            float a = step(abs(fract(e.x) - .5), .38) * step(0., e.y) * step(e.y, 1.7);
            c = mix(magenta * .13, mix(cyan, ambre, hash(vec3(floor(e.x), graine, 1.))) * (.4 + .5 * e.y), a);
          } else {
            // Miroir de comptoir et bouteilles
            float b = step(.95, h.y) * step(h.y, 2.3);
            c = chaud * mix(.24, .50, b);
            float v = hash(vec3(floor(h.x / .13), floor(h.y / .62), graine));
            c += mix(neon, chaud, v) * .8 * b * step(abs(fract(h.x / .13) - .5), .28) * step(fract(h.y / .62), .25 + .35 * v);
          }
        } else if (t == ty) c = d.y > 0. ? chaud * (.22 + 1.4 * step(abs(fract(h.z / 1.4) - .5), .11) * step(abs(h.x), 1.7)) : chaud * .13 * (.7 + .3 * step(.5, fract(h.x + floor(h.z))));
        else c = chaud * mix(.10, .24, step(1.05, h.y)) * (.55 + .22 * h.y) * (.8 + .2 * step(.06, abs(fract(h.z / .7) - .5)));
        c *= prof * 1.5;
        // Silhouettes et suspensions, chacune sur son plan
        float tp = 1.9 * inv.z;
        if (tp < t) {
          vec3 q = o + d * tp;
          float x = abs(fract(q.x / 1.55 + graine) - .5) * 1.55, a = hash(vec3(floor(q.x / 1.55 + graine), graine, 7.));
          float corps = step(x, .23 - .06 * smoothstep(1., 1.4, q.y)) * step(q.y, 1.38);
          corps = max(corps, step(length(vec2(x, q.y - 1.56)), .13));
          float table = step(abs(q.y - .74), .03) * step(x, .55) + step(x, .03) * step(q.y, .74);
          c = mix(c, vec3(.018, .012, .014), max(corps * step(.45, a), genre == 0. ? table : 0.) * .92);
        }
        float tl = 1.0 * inv.z;
        if (tl < t && genre != 2.) {
          vec3 q = o + d * tl;
          vec2 k = vec2((fract(q.x / 1.1 + .5) - .5) * 1.1, q.y - 2.35);
          c += chaud * (3.2 * smoothstep(.11, .07, length(k)) + .10 / (.12 + dot(k, k) * 5.));
        }
        return c;
      }
      void main() {
        vec3 neon = teinte(vB.x), d = normalize(vR);
        float ax = abs(vP.x), y = vP.y, fw = fwidth(vP.x) + .002;
        vec3 bois = mix(vec3(.020, .034, .060), mix(vec3(.062, .018, .040), vec3(.018, .050, .046), step(.66, vB.z)), step(.33, vB.z));
        vec3 c = bois * (.35 + vL * 1.0);
        float vantail = min(abs(ax - .72), min(abs(ax - 2.2), abs(y - 2.55)));
        bool verre = y < 3.05 && ax < 2.2 && y > (ax < .72 ? .12 : .55) && vantail > .045;
        if (vB.y < .5) {
          if (y < 3.05 && ax < 2.2) c = vec3(.060, .062, .078) * (.35 + vL * .8) * (.62 + .38 * smoothstep(.0, .5, abs(fract(y * 7.) - .5) * 2.));
        } else if (verre) {
          c = interieur(vec3(vP.xy, 0.), d, vB.w, vB.z * 13., neon);
          // Vitre : reflet mouillé de la rue
          float F = .05 + .6 * pow(1. - abs(d.z), 4.);
          c = c * (1. - F) + (vL * .35 + vec3(.02, .03, .07)) * F;
          c += neon * .10 * smoothstep(1.1, 0., 3.05 - y);
        } else c += neon * .05;
        // Moulures, puis bandeau d'enseigne au néon
        c *= 1. - .5 * step(abs(y - 3.12), .035);
        if (y > 3.18 && y < 3.98) {
          vec2 t = vec2(vP.x / 4.3 + .5, (y - 3.18) / .8);
          float n = mod(vB.x, 12.);
          vec2 uv = vec2((clamp(t.x, .01, .99) + mod(n, 2.)) * .5, 1. - (floor(n / 2.) + 1. - t.y) / 6.);
          vec3 e = texture2D(enseignes, uv).rgb;
          c = bois * (.25 + vL * .5) + e * (vB.y > .5 ? 2.1 : .10) + neon * .045 * vB.y;
        }
        gl_FragColor = vec4(brumer(c, vD), 1.);
      }`,
  });
}

export function creerBoutiques(liste: Boutique[], anisotropie: number, points: Points, sources: Source[]) {
  const g = new Group(), semis: Semis[] = [], mat = new Matrix4(), q = new Quaternion();
  const geo = new PlaneGeometry(LARGEUR_BOUTIQUE, 4.1).translate(0, 2.05, 0);
  const pose = (b: Boutique) => new Matrix4().compose(b.p, q.setFromAxisAngle(Y, b.angle), UN);
  semis.push(new Semis(geo, materiauDevanture(anisotropie), liste.map(pose), {
    rayon: 4,
    attribut: { nom: 'boutique', taille: 4, valeurs: liste.flatMap((b) => [b.type, b.ouverte ? 1 : 0, b.graine, COMMERCES[b.type].genre]) },
  }));

  const ouvertes = liste.filter((b) => b.ouverte), P = CONFIG.palette;
  const couleurs = { ambre: new Color(P.ambre), cyan: new Color(P.cyan), magenta: new Color(P.magenta) };
  const avant = new Vector3(), cote = new Vector3();

  // Stores rayés avec lambrequin
  const bandes = [];
  for (let i = 0; i < 12; i++) {
    const t = i % 2 ? 0xffffff : 0x3a3a44, x = (i - 5.5) * .39;
    bandes.push(colorer(new BoxGeometry(.39, .035, 1.55).rotateX(.34).translate(x, 2.84, .76), t));
    bandes.push(colorer(new BoxGeometry(.39, .24, .025).translate(x, 2.47, 1.49), t));
  }
  const avecStore = ouvertes.filter((b) => b.graine < .62 && COMMERCES[b.type].genre !== 2);
  
  const teintes = [0xb84a78, 0x3f8fb0, 0xc08a50, 0x5a66a8].map((c) => new Color(c));
  semis.push(new Semis(mergeGeometries(bandes)!, materiauObjet({ droit: true }), avecStore.map(pose), { portee: 170, rayon: 4, couleurs: avecStore.map((b) => teintes[b.type % 4]) }));

  // Enseignes en drapeau
  const ordre = { 'Café du Halo': 0, 'Boulangerie Minuit': 1, 'CINÉMA MIRADOR': 2, 'Bar Azur': 3, 'Librairie Encre & Pluie': 4, 'Fleurs de Nuit': 5, 'HÔTEL DES ÉCHOS': 6, 'DISQUES SATELLITE': 7 } as Record<string, number>;
  const drap = ouvertes.filter((b) => b.graine > .30 && COMMERCES[b.type].nom in ordre);
  const pg = new PlaneGeometry(.8, 3.2);
  pg.setAttribute('case_', new InstancedBufferAttribute(new Float32Array(drap.map((b) => ordre[COMMERCES[b.type].nom])), 1));
  const drapeaux = new InstancedMesh(pg, materiau({
    side: 2, uniforms: { t: { value: atlasDrapeaux(anisotropie) } },
    vertexShader: 'attribute float case_; varying vec2 q; varying float vD; varying float vK; void main() { vK = case_; q = uv; vec4 w = instanceMatrix * vec4(position, 1.); w.y += hauteur(instanceMatrix[3].xz); vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec2 q; varying float vD, vK; uniform sampler2D t;
      void main() { vec2 p = gl_FrontFacing ? q : vec2(1. - q.x, q.y); gl_FragColor = vec4(brumer(texture2D(t, vec2((p.x + vK) / 8., p.y)).rgb * 2.4, vD * .8), 1.); }`,
  }), drap.length);
  drap.forEach((b, i) => {
    cote.set(Math.cos(b.angle), 0, -Math.sin(b.angle)); avant.set(Math.sin(b.angle), 0, Math.cos(b.angle));
    const p = b.p.clone().addScaledVector(cote, 2.25).addScaledVector(avant, .62).setY(5.9);
    drapeaux.setMatrixAt(i, mat.compose(p, q.setFromAxisAngle(Y, b.angle + Math.PI / 2), UN));
    const c = couleurs[DRAPEAUX[ordre[COMMERCES[b.type].nom]].teinte];
    points.push({ p: p.clone(), c, t: .55, reflet: true });
  });
  drapeaux.frustumCulled = false;
  g.add(drapeaux);

  // Lumière des vitrines sur le trottoir
  for (const b of ouvertes) {
    const c = couleurs[COMMERCES[b.type].teinte];
    avant.set(Math.sin(b.angle), 0, Math.cos(b.angle));
    sources.push({ x: b.p.x + avant.x * 1.6, z: b.p.z + avant.z * 1.6, couleur: c, force: .75, hauteur: 2.3 });
  }
  return { groupe: g, semis };
}
