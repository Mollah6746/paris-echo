import { AdditiveBlending, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial } from 'three';
import { ROUES } from './surface';

/** Arrondit les passages de roue au pixel près et dessine joints, prises d'air et bas de caisse. */
function detailler(m: MeshPhysicalMaterial) {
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
          if (distance(cote, vec2(${ROUES.zAvant.toFixed(3)}, ${ROUES.rayonAvant.toFixed(3)})) < ${(ROUES.rayonAvant + 0.02).toFixed(3)}) discard;
          if (distance(cote, vec2(${ROUES.zArriere.toFixed(3)}, ${ROUES.rayonArriere.toFixed(3)})) < ${(ROUES.rayonArriere + 0.022).toFixed(3)}) discard;
        }
        float sombre = 0., joint = 0.;
        // Bas de caisse en carbone
        sombre = 1. - interieur(vCaisse.y - .235 - .05 * smoothstep(.9, -.9, cote.x));
        if (abs(vCaisse.x) > .72) {
          float d = seg(cote, vec2(.80, .27), vec2(.74, .60));
          d = min(d, seg(cote, vec2(.74, .60), vec2(.62, .74)));
          d = min(d, seg(cote, vec2(-.42, .30), vec2(-.52, .56)));
          d = min(d, seg(cote, vec2(-.52, .56), vec2(-.44, .78)));
          d = min(d, seg(cote, vec2(.80, .27), vec2(-.42, .30)));
          joint = trait(d, .0045);
          // Prise d'air devant la roue arrière
          vec2 q = cote - vec2(-.70, .54);
          q.x += (q.y) * .55;
          float prise = min(min(.105 - q.x, q.x + .12), min(.125 - q.y - q.x * .2, q.y + .13));
          sombre = max(sombre, interieur(prise));
        } else if (vCaisse.y > .45) {
          float ax = abs(vCaisse.x);
          float bord = mix(.40, .60, smoothstep(2., 1., cote.x));
          joint = trait(abs(ax - bord), .004) * step(.9, cote.x) * step(cote.x, 1.93);
          joint = max(joint, trait(abs(cote.x - 1.93 + ax * ax * .5), .004) * step(ax, bord));
          // Ouïes de capot
          vec2 o = vec2(ax - .27 - (cote.x - 1.35) * .10, cote.x - 1.34);
          float ouie = min(.075 - abs(o.x), .17 - abs(o.y + o.x * .8));
          sombre = max(sombre, interieur(ouie) * step(.35, fract(o.y * 17.)));
        }
        // Bandeau arrière noir, encadré par la peinture
        if (vCaisse.z < -1.98) {
          vec2 q = abs(vec2(vCaisse.x, vCaisse.y - .575)) - vec2(.80 - .25 * (vCaisse.y - .575), .20);
          sombre = max(sombre, 1. - interieur(length(max(q + .05, 0.)) - .05));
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

export function creerMateriaux(peinture: number, neon: number) {
  const caisse = new MeshPhysicalMaterial({
    color: peinture, metalness: 0.72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.5,
  });
  detailler(caisse);
  return {
    caisse,
    toit: new MeshPhysicalMaterial({ color: peinture, metalness: 0.72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.5 }),
    vitre: new MeshPhysicalMaterial({ color: 0x03050a, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 }),
    carbone: new MeshStandardMaterial({ color: 0x07080c, metalness: 0.3, roughness: 0.42, side: DoubleSide }),
    gomme: new MeshStandardMaterial({ color: 0x08090b, roughness: 0.72 }),
    jante: new MeshStandardMaterial({ color: 0x5a6274, metalness: 0.95, roughness: 0.26, envMapIntensity: 1.6 }),
    disque: new MeshStandardMaterial({ color: 0x33363d, metalness: 0.9, roughness: 0.4 }),
    phare: lumineux(0xdcecff, 5),
    feu: lumineux(0xff1430, 2.2),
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
        float ombre = smoothstep(.35, -.35, d) * .92;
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
      varying float vT; varying float bord;
      void main() {
        vT = uv.y;
        vec4 m = modelViewMatrix * vec4(position, 1.);
        bord = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz)));
        gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      varying float vT; varying float bord; uniform float force;
      void main() {
        float t = clamp(vT, 0., 1.);
        float a = pow(1. - t, 2.2) * smoothstep(.0, .55, bord) * smoothstep(0., .04, t);
        gl_FragColor = vec4(vec3(.62, .78, 1.) * a * .045 * force, 1.);
      }`,
  });
}
