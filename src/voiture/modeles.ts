import { BoxGeometry, CylinderGeometry, Vector3, type BufferGeometry } from 'three';
import type { CleVoiture } from '../config';
import { bande, creerForme, type Dessin, type Forme } from './surface';

const boite = (l: number, h: number, p: number, x: number, y: number, z: number, rx = 0, rz = 0) =>
  new BoxGeometry(l, h, p).rotateX(rx).rotateZ(rz).translate(x, y, z);

/** Profil d'aile extrudé sur la largeur, bouts relevés. */
function lame(largeur: number, corde: number, y: number, z: number, releve: number) {
  const g = new BoxGeometry(largeur, 0.036, corde, 24, 1, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = p.getZ(i) / corde + 0.5;
    const r = Math.abs(x / largeur) * 2;
    p.setY(i, p.getY(i) * (0.4 + 1.3 * t * (1.2 - t)) + (1 - t) * 0.05 + releve * r ** 4);
    p.setZ(i, p.getZ(i) - 0.13 * r * r);
  }
  g.translate(0, y, z);
  g.computeVertexNormals();
  return g;
}

/** Cadre lumineux carré posé face à la route. */
function cadre(x: number, y: number, z: number, c: number, e: number, lacet = 0) {
  const d = c / 2, cotes = [[c + e, e, 0, d], [c + e, e, 0, -d], [e, c - e, d, 0], [e, c - e, -d, 0]];
  return cotes.map(([l, h, dx, dy]) => new BoxGeometry(l, h, .016).translate(dx, dy, 0).rotateY(lacet).translate(x, y, z));
}

type P2 = readonly [number, number];
/** Ce que le shader de peinture dessine sur la caisse. */
export interface Detail {
  /** Contour de la portière : segments [z, y]. */
  joints: ReadonlyArray<readonly [P2, P2]>;
  /** Prise d'air devant la roue arrière : centre [z, y] et taille. */
  prise: readonly [number, number, number];
  /** Fin du capot (z) et centre des ouïes ; `ouies` : leur demi-longueur, 0 pour aucune. */
  capot: { avant: number; arriere: number; ouies: number };
  /** Derrière la roue arrière, la caisse s'arrête à cette hauteur : le pneu reste visible. 0 : caisse pleine. */
  echancrure: number;
  /** Roue arrière cachée sous la caisse. */
  carenee: boolean;
}
interface Lumieres { phares: BufferGeometry[]; feux: BufferGeometry[] }
export interface Modele {
  cle: CleVoiture;
  forme: Forme;
  detail: Detail;
  /** Hauteurs du bandeau vitré de la poupe. */
  bandeau: P2;
  /** Pavillon peint, du haut du pare-brise à la lunette. */
  toit: P2 | null;
  jante: 'branches' | 'disque' | 'blocs';
  sorties: { points: readonly P2[]; z: number; rayon: number; etire: number };
  phare: readonly [number, number, number];
  carbone: () => BufferGeometry[];
  /** Pièces de la couleur de la caisse : aileron, dérive. */
  peint: () => BufferGeometry[];
  neons: () => BufferGeometry[];
  lumieres: () => Lumieres;
  /** Version épaissie, lisible de loin, pour les échos. */
  lumieresEcho: () => Lumieres;
  corpsEcho: () => BufferGeometry[];
}

const retros = (s: number, x: number, y: number, z: number) => [boite(.15, .018, .05, (x - .12) * s, y - .04, z + .02, 0, .25 * s), boite(.17, .085, .10, x * s, y, z, 0, .06 * s)];
const deux = <T>(f: (s: number) => T[]) => [1, -1].flatMap(f);

// --- Nocturne : le coupé des débuts, nez en lame et hanches larges
const dessinNocturne: Dessin = {
  nez: 2.28, poupe: -2.22, cintrageNez: .42, cintragePoupe: .16, creux: 1,
  roues: { zAvant: 1.36, zArriere: -1.34, rayonAvant: .345, rayonArriere: .365, xAvant: .835, xArriere: .80, largeurAvant: .27, largeurArriere: .40 },
  caisse: [
      [[2.28, .60, .17], [2.1, .80, .15], [1.75, .90, .15], [1.36, .93, .16], [.9, .90, .16], [.3, .875, .16], [-.4, .875, .17], [-.9, .92, .17], [-1.34, .95, .18], [-1.8, .92, .30], [-2.1, .85, .42], [-2.22, .80, .46]],
      [[2.28, .69, .27], [2.1, .87, .30], [1.75, .955, .35], [1.36, .985, .42], [.9, .955, .40], [.3, .905, .37], [-.4, .90, .39], [-.9, .955, .45], [-1.34, 1.005, .50], [-1.8, .99, .51], [-2.1, .94, .52], [-2.22, .90, .52]],
      [[2.28, .69, .37], [2.1, .87, .46], [1.75, .945, .60], [1.36, .965, .745], [.9, .935, .72], [.3, .885, .69], [-.4, .885, .72], [-.9, .94, .785], [-1.34, .985, .845], [-1.8, .97, .845], [-2.1, .925, .825], [-2.22, .89, .80]],
      [[2.28, .54, .405], [2.1, .67, .515], [1.75, .74, .675], [1.36, .79, .81], [.9, .775, .79], [.3, .76, .755], [-.4, .76, .79], [-.9, .79, .865], [-1.34, .81, .93], [-1.8, .80, .92], [-2.1, .77, .89], [-2.22, .74, .865]],
      [[2.28, .28, .415], [2.1, .37, .515], [1.75, .42, .625], [1.36, .45, .69], [.9, .47, .75], [.3, .47, .80], [-.4, .47, .85], [-.9, .48, .865], [-1.34, .49, .885], [-1.8, .49, .89], [-2.1, .48, .885], [-2.22, .47, .875]],
      [[2.28, 0, .42], [2.1, 0, .525], [1.75, 0, .64], [1.36, 0, .71], [.9, 0, .775], [.3, 0, .83], [-.4, 0, .87], [-.9, 0, .88], [-1.34, 0, .885], [-1.8, 0, .89], [-2.1, 0, .89], [-2.22, 0, .88]],
  ],
  bulle: { avant: 1.12, arriere: -1.9, cintrage: .34, lignes: [
      [[1.12, .52, .72], [.8, .67, .755], [.3, .755, .755], [-.4, .755, .79], [-.9, .70, .855], [-1.4, .58, .875], [-1.9, .44, .87]],
      [[1.12, .50, .735], [.8, .60, .83], [.3, .585, 1.0], [0, .565, 1.07], [-.4, .55, 1.085], [-.9, .52, 1.03], [-1.4, .47, .945], [-1.9, .40, .875]],
      [[1.12, .26, .755], [.8, .32, .875], [.3, .32, 1.055], [0, .31, 1.125], [-.4, .30, 1.14], [-.9, .28, 1.085], [-1.4, .26, .985], [-1.9, .22, .89]],
      [[1.12, 0, .76], [.8, 0, .885], [.3, 0, 1.07], [0, 0, 1.14], [-.4, 0, 1.155], [-.9, 0, 1.10], [-1.4, 0, .995], [-1.9, 0, .895]],
  ] },
};
function nocturne(): Modele {
  const f = creerForme(dessinNocturne), { surfaceDessus, surfaceFlanc, filetPoupe } = f;
  return {
    cle: 'nocturne', forme: f, bandeau: [.185, .35], toit: [0, -.72], jante: 'branches',
    sorties: { points: [[.34, .425], [-.34, .425]], z: -2.25, rayon: .056, etire: 1.55 }, phare: [.66, .50, 1.98],
    detail: {
      joints: [[[.80, .27], [.74, .60]], [[.74, .60], [.62, .74]], [[-.42, .30], [-.52, .56]], [[-.52, .56], [-.44, .78]], [[.80, .27], [-.42, .30]]],
      prise: [-.70, .54, 1], capot: { avant: 1.93, arriere: .9, ouies: .17 }, echancrure: .515, carenee: false,
    },
    carbone: () => [
      boite(1.5, .05, 2.75, 0, .17, .5), boite(1.12, .05, 1.2, 0, .17, -1.2),
      new CylinderGeometry(1.55, 1.55, .022, 48, 1, false, -0.62, 1.24).translate(0, .125, .84),
      boite(.03, .10, 1.55, .90, .15, .03), boite(.03, .10, 1.55, -.90, .15, .03),
      boite(.014, .19, .085, .42, .965, -1.93, -.3), boite(.014, .19, .085, -.42, .965, -1.93, -.3),
      boite(1.16, .02, .74, 0, .245, -1.93, .27),
      boite(.022, .13, .66, .57, .225, -1.90, .27), boite(.022, .13, .66, -.57, .225, -1.90, .27),
      boite(1.10, .016, .10, 0, .245, -2.18),
      ...[-.40, -.20, 0, .20, .40].map((x) => boite(.012, .10, .58, x, .215, -1.92, .27)),
      ...deux((s) => retros(s, .95, .90, .50)),
    ],
    peint: () => [lame(1.60, .25, 1.06, -1.98, .015)],
    neons: () => [boite(1.15, .014, .02, 0, .115, 2.02), boite(1.0, .012, .02, 0, .125, -1.72), ...deux((s) => [boite(.02, .014, 2.0, .885 * s, .105, .02)])],
    // Double trait en écho à l'avant, bandeau continu à l'arrière
    lumieres: () => ({
      phares: deux((s) => [
        bande(surfaceDessus, [[.35, 1.72], [.85, 2.02], [1.75, 2.17]], .030, s), bande(surfaceDessus, [[.75, 1.70], [1.15, 1.90], [1.6, 1.99]], .013, s),
        boite(.13, .02, .02, .50 * s, .255, 2.19, 0, .12 * s),
      ]),
      feux: [...deux((s) => [bande(surfaceFlanc, [[.80, -2.0], [.78, -2.2]], .014, s), filetPoupe(.42 * s, .95 * s, .305, .009)]),
        filetPoupe(-.97, .97, .235, .015), boite(.16, .012, .012, 0, .335, -2.21)],
    }),
    lumieresEcho: () => ({ phares: deux((s) => [bande(surfaceDessus, [[.35, 1.72], [.85, 2.02], [1.75, 2.17]], .05, s, .02)]), feux: [filetPoupe(-.97, .97, .235, .045)] }),
    corpsEcho: () => [new BoxGeometry(1.6, .03, .26).translate(0, 1.08, -1.98), ...deux((s) => [new BoxGeometry(.02, .2, .09).translate(.42 * s, .97, -1.93)])],
  };
}

// --- Sillage : une goutte étirée, roues arrière carénées et dérive dorsale
const dessinSillage: Dessin = {
  nez: 2.45, poupe: -2.62, cintrageNez: .52, cintragePoupe: .30, creux: .55,
  roues: { zAvant: 1.50, zArriere: -1.45, rayonAvant: .335, rayonArriere: .355, xAvant: .84, xArriere: .75, largeurAvant: .27, largeurArriere: .32 },
  caisse: [
      [[2.45, .52, .15], [2.25, .76, .14], [1.9, .89, .14], [1.5, .93, .15], [1.0, .91, .15], [.3, .90, .15], [-.5, .91, .15], [-1.0, .935, .15], [-1.45, .94, .15], [-1.9, .90, .16], [-2.35, .78, .22], [-2.62, .68, .30]],
      [[2.45, .62, .24], [2.25, .85, .27], [1.9, .95, .32], [1.5, .985, .40], [1.0, .96, .38], [.3, .94, .36], [-.5, .95, .38], [-1.0, .985, .42], [-1.45, 1.0, .45], [-1.9, .965, .46], [-2.35, .85, .46], [-2.62, .76, .46]],
      [[2.45, .62, .32], [2.25, .85, .41], [1.9, .94, .60], [1.5, .965, .775], [1.0, .94, .715], [.3, .915, .66], [-.5, .92, .67], [-1.0, .955, .71], [-1.45, .975, .75], [-1.9, .945, .75], [-2.35, .83, .72], [-2.62, .74, .69]],
      [[2.45, .48, .35], [2.25, .64, .46], [1.9, .72, .665], [1.5, .77, .83], [1.0, .765, .775], [.3, .75, .72], [-.5, .75, .74], [-1.0, .77, .785], [-1.45, .78, .83], [-1.9, .76, .825], [-2.35, .68, .78], [-2.62, .61, .745]],
      [[2.45, .25, .36], [2.25, .34, .46], [1.9, .39, .57], [1.5, .42, .64], [1.0, .44, .70], [.3, .45, .755], [-.5, .45, .80], [-1.0, .46, .82], [-1.45, .46, .825], [-1.9, .45, .815], [-2.35, .42, .785], [-2.62, .39, .755]],
      [[2.45, 0, .365], [2.25, 0, .47], [1.9, 0, .585], [1.5, 0, .66], [1.0, 0, .725], [.3, 0, .785], [-.5, 0, .82], [-1.0, 0, .835], [-1.45, 0, .835], [-1.9, 0, .825], [-2.35, 0, .79], [-2.62, 0, .76]],
  ],
  bulle: { avant: 1.3, arriere: -2.35, cintrage: .46, lignes: [
      [[1.3, .46, .665], [.95, .62, .70], [.4, .72, .72], [-.3, .70, .745], [-.9, .60, .80], [-1.6, .42, .82], [-2.35, .20, .775]],
      [[1.3, .44, .68], [.95, .56, .775], [.4, .56, .945], [0, .54, 1.01], [-.3, .52, 1.015], [-.9, .44, .98], [-1.6, .31, .90], [-2.35, .17, .78]],
      [[1.3, .23, .70], [.95, .30, .82], [.4, .305, 1.0], [0, .295, 1.065], [-.3, .285, 1.07], [-.9, .24, 1.04], [-1.6, .17, .945], [-2.35, .09, .79]],
      [[1.3, 0, .705], [.95, 0, .83], [.4, 0, 1.012], [0, 0, 1.08], [-.3, 0, 1.085], [-.9, 0, 1.055], [-1.6, 0, .955], [-2.35, 0, .795]],
  ] },
};
function sillage(): Modele {
  const f = creerForme(dessinSillage), { surfaceDessus, filetPoupe } = f;
  /** Dérive : une lame qui prolonge la bulle jusqu'à la poupe. */
  const derive = () => {
    const g = new BoxGeometry(.022, 1, 1.75, 1, 4, 24), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = .5 - p.getZ(i) / 1.75, h = p.getY(i) + .5, haut = 1.045 + .035 * t - .10 * t ** 6, bas = .80 - .03 * t;
      p.setXYZ(i, p.getX(i) * (1 - .6 * h), bas + (haut - bas) * h, -.95 - 1.68 * t - .10 * h * t);
    }
    g.computeVertexNormals();
    return g;
  };
  const trait = (e: number, ecart: number) => deux((s) => [bande(surfaceDessus, [[2.98, 2.28], [1.6, 2.22], [.75, 2.12], [.35, 1.82]], e, s, ecart)]);
  return {
    cle: 'sillage', forme: f, bandeau: [.185, .35], toit: null, jante: 'disque',
    sorties: { points: [[.13, .43], [-.13, .43]], z: -2.62, rayon: .06, etire: 1.25 }, phare: [.60, .44, 2.05],
    detail: {
      joints: [[[.98, .27], [.92, .54]], [[.92, .54], [.74, .67]], [[-.42, .27], [-.56, .52]], [[-.56, .52], [-.48, .68]], [[.98, .27], [-.42, .27]]],
      prise: [-.80, .50, .8], capot: { avant: 2.0, arriere: 1.12, ouies: 0 }, echancrure: 0, carenee: true,
    },
    carbone: () => [
      boite(1.5, .05, 3.1, 0, .155, .5), boite(1.12, .05, 1.4, 0, .155, -1.4),
      new CylinderGeometry(1.5, 1.5, .02, 48, 1, false, -.60, 1.2).translate(0, .115, 1.04),
      boite(.03, .07, 3.1, .925, .13, -.35), boite(.03, .07, 3.1, -.925, .13, -.35),
      boite(1.0, .02, .7, 0, .235, -2.32, .2), ...[-.42, -.14, .14, .42].map((x) => boite(.012, .11, .62, x, .20, -2.32, .2)),
      ...deux((s) => retros(s, .89, .80, .70)),
    ],
    peint: () => [derive()],
    neons: () => [boite(1.0, .012, .02, 0, .105, 2.22), boite(.8, .012, .02, 0, .12, -2.2), ...deux((s) => [boite(.02, .014, 3.0, .905 * s, .10, -.35)])],
    // Un seul fil d'une aile à l'autre, devant comme derrière
    lumieres: () => ({ phares: trait(.022, .008), feux: [filetPoupe(-.99, .99, .24, .013), filetPoupe(-.99, .99, .32, .006), boite(.014, .16, .012, 0, .945, -2.735)] }),
    lumieresEcho: () => ({ phares: trait(.05, .02), feux: [filetPoupe(-.99, .99, .24, .045)] }),
    corpsEcho: () => [derive()],
  };
}

// --- Pavé : compacte et carrée, voies larges, hayon droit et phares en cadres
const dessinPave: Dessin = {
  nez: 1.98, poupe: -1.90, cintrageNez: .20, cintragePoupe: .10, creux: 1.35,
  roues: { zAvant: 1.24, zArriere: -1.20, rayonAvant: .355, rayonArriere: .365, xAvant: .86, xArriere: .84, largeurAvant: .29, largeurArriere: .38 },
  caisse: [
      [[1.98, .72, .20], [1.85, .86, .18], [1.6, .95, .18], [1.24, .97, .19], [.8, .93, .19], [.25, .885, .19], [-.35, .885, .19], [-.8, .94, .20], [-1.2, .98, .21], [-1.55, .96, .30], [-1.8, .90, .38], [-1.90, .86, .40]],
      [[1.98, .80, .32], [1.85, .93, .36], [1.6, 1.005, .42], [1.24, 1.02, .47], [.8, .975, .45], [.25, .905, .42], [-.35, .905, .43], [-.8, .98, .48], [-1.2, 1.03, .52], [-1.55, 1.015, .53], [-1.8, .96, .52], [-1.90, .93, .50]],
      [[1.98, .80, .56], [1.85, .93, .64], [1.6, .995, .73], [1.24, 1.005, .815], [.8, .955, .80], [.25, .89, .79], [-.35, .89, .81], [-.8, .96, .865], [-1.2, 1.01, .90], [-1.55, .995, .90], [-1.8, .945, .875], [-1.90, .92, .85]],
      [[1.98, .62, .60], [1.85, .74, .69], [1.6, .80, .785], [1.24, .83, .87], [.8, .81, .855], [.25, .78, .85], [-.35, .78, .87], [-.8, .81, .925], [-1.2, .84, .955], [-1.55, .83, .95], [-1.8, .80, .925], [-1.90, .78, .90]],
      [[1.98, .32, .625], [1.85, .40, .715], [1.6, .45, .79], [1.24, .48, .835], [.8, .49, .875], [.25, .49, .90], [-.35, .49, .92], [-.8, .50, .935], [-1.2, .50, .945], [-1.55, .50, .945], [-1.8, .49, .93], [-1.90, .48, .91]],
      [[1.98, 0, .63], [1.85, 0, .725], [1.6, 0, .80], [1.24, 0, .85], [.8, 0, .89], [.25, 0, .915], [-.35, 0, .93], [-.8, 0, .945], [-1.2, 0, .95], [-1.55, 0, .95], [-1.8, 0, .935], [-1.90, 0, .915]],
  ],
  bulle: { avant: .92, arriere: -1.72, cintrage: .20, lignes: [
      [[.92, .60, .86], [.65, .74, .87], [.2, .775, .855], [-.4, .775, .875], [-.9, .765, .92], [-1.35, .73, .945], [-1.72, .66, .94]],
      [[.92, .58, .875], [.65, .67, .975], [.2, .655, 1.20], [-.05, .645, 1.265], [-.4, .64, 1.29], [-.9, .63, 1.28], [-1.35, .60, 1.22], [-1.72, .58, .955]],
      [[.92, .30, .895], [.65, .36, 1.01], [.2, .36, 1.25], [-.05, .355, 1.32], [-.4, .35, 1.345], [-.9, .345, 1.335], [-1.35, .33, 1.275], [-1.72, .32, .965]],
      [[.92, 0, .90], [.65, 0, 1.02], [.2, 0, 1.262], [-.05, 0, 1.333], [-.4, 0, 1.358], [-.9, 0, 1.348], [-1.35, 0, 1.287], [-1.72, 0, .97]],
  ] },
};
function pave(): Modele {
  const f = creerForme(dessinPave), q = new Vector3();
  const avant = (e: number) => deux((s) => [.70, .46].flatMap((x, i) => cadre(x * s, .455, 1.985 - .20 * (x / .95) ** 2, i ? .13 : .17, e, s * x * .42)));
  const arriere = (e: number) => deux((s) => [.74, .53].flatMap((a) => { f.pointPoupe(a * s, .285, q); return cadre(q.x, q.y, f.poupe - .018 + .07 * a * a, .105, e, s * a * .15); }));
  return {
    cle: 'pave', forme: f, bandeau: [.19, .47], toit: [.02, -1.38], jante: 'blocs',
    sorties: { points: [[-.40, .40], [-.56, .40]], z: -1.93, rayon: .056, etire: 1 }, phare: [.62, .50, 1.75],
    detail: {
      joints: [[[.72, .30], [.70, .62]], [[.70, .62], [.58, .83]], [[-.50, .30], [-.56, .60]], [[-.56, .60], [-.46, .84]], [[.72, .30], [-.50, .30]]],
      prise: [-.70, .60, .8], capot: { avant: 1.72, arriere: .95, ouies: .13 }, echancrure: .50, carenee: false,
    },
    carbone: () => [
      boite(1.5, .05, 2.5, 0, .19, .4), boite(1.2, .05, 1.0, 0, .19, -1.2),
      boite(1.72, .05, .30, 0, .165, 1.80), boite(1.60, .10, .06, 0, .215, 1.93),
      boite(.04, .12, 1.5, .92, .18, .02), boite(.04, .12, 1.5, -.92, .18, .02),
      boite(1.30, .02, .55, 0, .27, -1.68, .24), ...deux((s) => { f.pointPoupe(.635 * s, .285, q); return [boite(.34, .13, .08, q.x, q.y, f.poupe + .065)]; }), ...[-.45, -.15, .15, .45].map((x) => boite(.014, .11, .45, x, .24, -1.68, .24)),
      ...deux((s) => [boite(.02, .15, .20, .40 * s, 1.335, -1.44, .2), ...retros(s, .97, 1.00, .42)]),
    ],
    peint: () => [lame(1.46, .40, 1.40, -1.56, -.03)],
    neons: () => [boite(1.4, .014, .02, 0, .135, 1.95), boite(1.1, .012, .02, 0, .145, -1.6), ...deux((s) => [boite(.02, .014, 1.7, .90 * s, .12, .02)])],
    lumieres: () => ({ phares: avant(.017), feux: [...arriere(.015), boite(.30, .012, .012, 0, 1.385, -1.765)] }),
    lumieresEcho: () => ({ phares: avant(.04), feux: arriere(.035) }),
    corpsEcho: () => [new BoxGeometry(1.46, .03, .40).translate(0, 1.40, -1.60)],
  };
}

const FABRIQUES: Record<CleVoiture, () => Modele> = { nocturne, sillage, pave };
const prets = new Map<CleVoiture, Modele>();
export function modele(cle: CleVoiture) {
  let m = prets.get(cle);
  if (!m) prets.set(cle, m = FABRIQUES[cle]());
  return m;
}
