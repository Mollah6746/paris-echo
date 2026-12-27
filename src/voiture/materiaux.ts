import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector3, Vector4 } from 'three';
import { COMMUN, GLSL_COMMUN, GLSL_SOMMET } from '../monde/commun';
import type { Modele } from './modeles';

/** Lampadaires les plus proches, dans le repère de la voiture (w = intensité), et position de la caméra. */
export const LAMPES_CAISSE = { lampesCaisse: { value: [new Vector4(), new Vector4(), new Vector4()] }, cameraCaisse: { value: new Vector3() } };

/**
 * Lampadaires reflétés dans la peinture. Une source ponctuelle y dessinerait un rond : on la
 * traite comme un tube parallèle à la voiture, donc le reflet file le long des courbes.
 */
function filer(m: MeshPhysicalMaterial, force: number, nacre = { value: new Vector4() }) {
  const avant = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    avant.call(m, s, r);
    Object.assign(s.uniforms, LAMPES_CAISSE, { nacre });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPf, vNf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPf = position; vNf = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPf, vNf; uniform vec4 lampesCaisse[3], nacre; uniform vec3 cameraCaisse;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        // Nacre : la teinte vire sur les bords fuyants
        diffuseColor.rgb = mix(diffuseColor.rgb, nacre.rgb, nacre.a * smoothstep(.12, .75, 1. - abs(dot(normal, normalize(vViewPosition)))) * min(metalnessFactor * 5., 1.));`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        vec3 nf = normalize(vNf);
        vec2 nt = normalize(nf.xy + 1e-4), vt = normalize(cameraCaisse.xy - vPf.xy + vec2(0., .8));
        for (int i = 0; i < 3; i++) {
          vec2 lt = normalize(lampesCaisse[i].xy - vPf.xy);
          float k = max(dot(nt, normalize(lt + vt)), 0.), dz = (vPf.z - lampesCaisse[i].z) / 3.2;
          totalEmissiveRadiance += vec3(1., .42, .12) * (pow(k, 220.) * .55 + pow(k, 26.) * .045) * exp(-dz * dz) * lampesCaisse[i].w * (1. - nf.z * nf.z) * mix(.3, 1., clearcoat) * ${force.toFixed(2)};
        }`);
  };
  // Clé distincte : sans elle, three.js réutiliserait le programme d'un matériau différent.
  m.customProgramCacheKey = () => `filer${force}${m.name}`;
  return m;
}

/** Reflet de la voiture dans la chaussée : même géométrie, retournée, qui s'efface avec la profondeur. */
export function materiauReflet(couleur: number) {
  const emis = 0;
  return new ShaderMaterial({
    transparent: true, side: DoubleSide,
    uniforms: { ...COMMUN, couleur: { value: new Color(couleur) }, emis: { value: emis } },
    vertexShader: GLSL_COMMUN + GLSL_SOMMET + `varying vec3 vM; varying float vH; varying vec3 vN;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); float y = w.y - hauteur(w.xz); vM = w.xyz; vH = -y; vN = normal; gl_Position = enSurface(projectionMatrix * viewMatrix * w, vec3(w.x, y, w.z)); }`,
    fragmentShader: GLSL_COMMUN + /* glsl */ `
      varying vec3 vM; varying float vH; varying vec3 vN; uniform vec3 couleur; uniform float emis;
      void main() {
        if (vH < .0) discard;
        // Le grain de la route hache le reflet en traits verticaux
        float g = hash(vec3(floor(gl_FragCoord.x / 3.), floor(gl_FragCoord.y / 26. + hash(vec3(floor(gl_FragCoord.x / 3.))) * 3.), 1.));
        vec3 c = couleur * (emis + (lumiere(vM.xz) * .36 + vec3(.050, .060, .115)) * (.55 + .45 * abs(vN.x)));
        float a = exp(-vH * ${emis > 0 ? '.75' : '1.0'}) * (.62 + .38 * g) * ${emis > 0 ? '.62' : '.80'};
        gl_FragColor = vec4(c, a);
      }`,
  });
}

const n = (x: number) => x.toFixed(4);
const v2 = ([x, y]: readonly [number, number]) => `vec2(${n(x)}, ${n(y)})`;

/** Arrondit les passages de roue au pixel près et dessine joints, prises d'air et bas de caisse. */
function detailler(m: MeshPhysicalMaterial, M: Modele) {
  const R = M.forme.roues, D = M.detail, S = M.sorties, avant = v2([R.zAvant, R.rayonAvant]), arriere = v2([R.zArriere, R.rayonArriere]), ouie = R.zAvant - .02, k = D.prise[2];
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCaisse;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCaisse = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vCaisse;
        float seg(vec2 p, vec2 a, vec2 b) {
          vec2 e = b - a, q = p - a;
          return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.));
        }
        float trait(float d, float l) { float f = fwidth(d) + 1e-5; return 1. - smoothstep(l - f, l + f, d); }
        float interieur(float d) { float f = fwidth(d) + 1e-5; return smoothstep(-f, f, d); }`)
      .replace('#include <clipping_planes_fragment>', /* glsl */ `#include <clipping_planes_fragment>
        vec2 cote = vCaisse.zy;
        if (abs(vCaisse.x) > .76) {
          if (distance(cote, ${avant}) < ${n(R.rayonAvant + .02)}) discard;
          ${D.carenee ? '' : `if (distance(cote, ${arriere}) < ${n(R.rayonArriere + .022)}) discard;`}
        }
        ${D.echancrure ? `// Bas de caisse échancré derrière la roue : le pneu arrière reste visible
        if (abs(vCaisse.x) > .74 && vCaisse.z < ${n(R.zArriere - .11)} && vCaisse.y < ${n(D.echancrure)}) discard;` : ''}
        float sombre = 0., joint = 0.;
        // Bas de caisse en carbone
        sombre = 1. - interieur(vCaisse.y - .235 - .05 * smoothstep(.9, -.9, cote.x));
        if (abs(vCaisse.x) > .72) {
          float d = 9.;
          ${D.joints.map(([p, q]) => `d = min(d, seg(cote, ${v2(p)}, ${v2(q)}));`).join('\n          ')}
          ${D.carenee ? `// Trappe de la roue cachée
          d = min(d, max(abs(distance(cote, ${arriere}) - ${n(R.rayonArriere + .06)}), .20 - cote.y));` : ''}
          joint = trait(d, .0045);
          // Prise d'air devant la roue arrière
          vec2 q = (cote - ${v2([D.prise[0], D.prise[1]])}) / ${n(k)};
          q.x += (q.y) * .55;
          float prise = min(min(.105 - q.x, q.x + .12), min(.125 - q.y - q.x * .2, q.y + .13));
          sombre = max(sombre, interieur(prise));
        } else if (vCaisse.y > .45) {
          float ax = abs(vCaisse.x);
          float bord = mix(.40, .60, smoothstep(${n(D.capot.avant + .07)}, ${n(D.capot.arriere + .1)}, cote.x));
          joint = trait(abs(ax - bord), .004) * step(${n(D.capot.arriere)}, cote.x) * step(cote.x, ${n(D.capot.avant)});
          joint = max(joint, trait(abs(cote.x - ${n(D.capot.avant)} + ax * ax * .5), .004) * step(ax, bord));
          ${D.capot.ouies ? `// Ouïes de capot
          vec2 o = vec2(ax - .27 - (cote.x - ${n(ouie + .01)}) * .10, cote.x - ${n(ouie)});
          float ouie = min(.075 - abs(o.x), ${n(D.capot.ouies)} - abs(o.y + o.x * .8));
          sombre = max(sombre, interieur(ouie) * step(.35, fract(o.y * 17.)));` : ''}
        }
        if (vCaisse.z < ${n(M.forme.poupe + .2)} && vCaisse.y < .60) {
          // Bouclier : logements d'échappement et ouïes verticales derrière les roues
          ${S.points.map((p) => `sombre = max(sombre, 1. - interieur(length((vCaisse.xy - ${v2(p)}) / vec2(${n(S.etire)}, 1.)) - ${n(S.rayon + .022)}));`).join('\n          ')}
          ${D.echancrure ? `vec2 o = vec2(abs(vCaisse.x) - .735 - (vCaisse.y - .5) * .25, vCaisse.y - .545);
          sombre = max(sombre, 1. - interieur(max(abs(o.x) - .020, abs(o.y) - .075)));` : ''}
        }
        float noirci = max(sombre, joint);`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.006, .007, .010), noirci);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .5, noirci);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - noirci;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - noirci * .85;');
  };
}

/** Lumière émise, volontairement au-dessus de 1 pour alimenter le halo (bloom). */
export const lumineux = (couleur: number, force: number) => {
  const m = new MeshBasicMaterial({ color: new Color(couleur).multiplyScalar(force), side: DoubleSide });
  m.fog = false;
  return m;
};

export function creerMateriaux(M: Modele) {
  const neon = 0xffffff, nacre = { value: new Vector4() };
  const caisse = new MeshPhysicalMaterial({
    metalness: 0.72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: .95, name: `caisse-${M.cle}`,
  });
  detailler(caisse, M);
  filer(caisse, 1, nacre);
  return {
    caisse, nacre,
    toit: filer(new MeshPhysicalMaterial({ metalness: 0.72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: .8 }), .55, nacre),
    vitre: filer(new MeshPhysicalMaterial({ color: 0x03050a, metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: .7 }), .35),
    carbone: new MeshStandardMaterial({ color: 0x07080c, metalness: 0.3, roughness: 0.42, side: DoubleSide }),
    gomme: new MeshStandardMaterial({ color: 0x08090b, roughness: 0.72 }),
    jante: new MeshStandardMaterial({ color: 0x5a6274, metalness: 0.95, roughness: 0.26, envMapIntensity: 1.6 }),
    chaleur: lumineux(0xff5a1a, .10),
    flouRoue: new MeshBasicMaterial({ color: 0x1a2030, transparent: true, opacity: 0, depthWrite: false }),
    phare: lumineux(0xdcecff, 5),
    feu: lumineux(0xff1430, 3.4),
    neon: lumineux(neon, 3),
    halo: creerHaloSol(neon),
    flamme: creerFlamme(),
    faisceau: creerFaisceau(),
  };
}
export type Materiaux = ReturnType<typeof creerMateriaux>;

/** Lumière des néons répandue au sol, plus l'ombre de contact sous la caisse. */
function creerHaloSol(neon: number) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    // Couleur prémultipliée : l'alpha assombrit (ombre) et la couleur s'ajoute (néon).
    premultipliedAlpha: true,
    uniforms: { couleur: { value: new Color(neon) }, force: { value: 1 } },
    vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 p; uniform vec3 couleur; uniform float force;
      void main() {
        vec2 q = abs(p) - vec2(.72, 1.85);
        float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
        float bord = smoothstep(1.5, 0., length(p / vec2(2.6, 3.9)) * 1.5);
        float lueur = (.95 * exp(-abs(d - .12) * 4.2) + .30 * exp(-max(d, 0.) * 1.7)) * bord;
        float ombre = smoothstep(.22, -.35, d) * .80;
        gl_FragColor = vec4(couleur * lueur * force, ombre);
      }`,
  });
}

function creerFlamme() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { temps: { value: 0 }, force: { value: 0 }, couleur: { value: new Color(0x2a8cff) } },
    vertexShader: /* glsl */ `
      varying float vT; varying float bord; uniform float temps, force;
      void main() {
        float t = uv.y; vT = t;
        vec3 q = position;
        float onde = sin(temps * 71. + t * 9.) * .5 + sin(temps * 113. + t * 15.) * .5;
        q.xy *= 1. + onde * .22 * t;
        q.z *= force * (1. + onde * .16);
        vec4 m = modelViewMatrix * vec4(q, 1.);
        bord = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz)));
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT; varying float bord; uniform vec3 couleur; uniform float force;
      void main() {
        // Le MSAA peut extrapoler t hors de [0, 1] : sans borne, pow() renvoie une valeur invalide.
        float t = clamp(vT, 0., 1.);
        vec3 c = mix(vec3(1.6, 1.8, 2.2), couleur * 2.4, smoothstep(0., .35, t));
        c = mix(c, vec3(1.6, .25, 1.1), smoothstep(.45, 1., t));
        gl_FragColor = vec4(c * pow(1. - t, 1.3) * smoothstep(.0, .7, bord) * min(force, 1.), 1.);
      }`,
  });
}

function creerFaisceau() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    uniforms: { force: { value: 1 } },
    vertexShader: /* glsl */ `
      varying float vT, vFondu; varying float bord;
      void main() {
        vT = uv.y;
        vec4 m = modelViewMatrix * vec4(position, 1.);
        // S'efface au ras du sol et tout près de la caméra : aucune arête visible
        vFondu = smoothstep(.0, .7, (modelMatrix * vec4(position, 1.)).y) * smoothstep(1., 6., -m.z);
        bord = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz)));
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT, vFondu; varying float bord; uniform float force;
      void main() {
        float t = clamp(vT, 0., 1.);
        float a = clamp(vFondu, 0., 1.) * pow(1. - t, 2.2) * smoothstep(.0, .55, bord) * smoothstep(0., .04, t);
        gl_FragColor = vec4(vec3(.62, .78, 1.) * a * .030 * force, 1.);
      }`,
  });
}
