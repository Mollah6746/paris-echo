import { CatmullRomCurve3, Vector3 } from 'three';
import { CONFIG } from '../config';
import { borner, lisser } from '../coeur/maths';

export interface DefinitionPiste {
  /** Clé des records dans ce navigateur : ne jamais la changer. */
  cle: string;
  nom: string;
  /** Une ligne, pour l'écran de choix. */
  resume: string;
  largeur: number;
  /** Points de passage [x, z, altitude] d'une boucle fermée. */
  points: ReadonlyArray<readonly [number, number, number?]>;
  /** Altitudes imposées loin de la route (vallée, butte), [x, z, altitude]. */
  libres?: ReadonlyArray<readonly [number, number, number]>;
  /** Rectangles [x0, z0, x1, z1] réservés au décor particulier : aucun immeuble. */
  reserves?: ReadonlyArray<readonly [number, number, number, number]>;
  sol: 'bitume' | 'paves';
  /** Écran-titre : distance où se tient la voiture, monument [x, z] visé derrière elle. */
  accueil?: { distance: number; vers: readonly [number, number] };
  /** Longe la Seine et passe sous le pont. */
  quai?: boolean;
  /** Traverse la Seine et passe sous la tour. */
  tour?: boolean;
  /** Premier jour où ce circuit peut sortir au défi du jour : les défis déjà joués ne changent pas. */
  defiDepuis?: string;
  /** Voie rapide : chaussée d'en face, tunnels, portiques et tours. */
  rapide?: {
    /** Tunnels [début, fin], en mètres depuis la ligne. */
    tunnels: ReadonlyArray<readonly [number, number]>;
    /** Ponts qui enjambent la voie ; `metro` : une rame y passe. */
    ponts: ReadonlyArray<{ d: number; metro?: boolean }>;
  };
}

export interface Reperage {
  indice: number;
  /** Distance parcourue depuis la ligne de départ. */
  distance: number;
  /** Écart à l'axe, positif à gauche. */
  ecart: number;
  cap: number;
  courbure: number;
  /** Montée de la route, en mètres par mètre dans le sens de la course. */
  pente: number;
}

/** Terrain : une grille d'altitudes qui suit la route et se raccorde en douceur entre deux rues. */
export class Relief {
  static readonly N = 256;
  readonly x0: number;
  readonly z0: number;
  readonly maille: number;
  readonly h = new Float32Array(Relief.N * Relief.N);
  readonly min: number;

  constructor(piste: Piste, courbe: CatmullRomCurve3) {
    const { N } = Relief, D = piste.definition, m = D.points.length, L = piste.n, marge = 100;
    // Altitude le long de la route : points de passage repérés par leur distance, puis lissage
    const s = D.points.map((_, i) => { const l = courbe.getLengths(4000); return (l[Math.round((i / m) * 4000)] / l[4000]) * L; });
    let a = Float64Array.from({ length: L }, (_, i) => {
      let k = m - 1;
      while (k > 0 && s[k] > i) k--;
      const d = s[k], f = k + 1 < m ? s[k + 1] : L, t = (i - d) / (f - d);
      return (D.points[k][2] ?? 0) * (1 - t) + (D.points[(k + 1) % m][2] ?? 0) * t;
    });
    for (let passe = 0; passe < 3; passe++) a = a.map((_, i) => { let t = 0; for (let k = -11; k <= 11; k++) t += a[(i + k + L) % L]; return t / 23; });
    const { x, z } = piste, x0 = Math.min(...x) - marge, z0 = Math.min(...z) - marge;
    this.x0 = x0; this.z0 = z0;
    this.maille = Math.max(Math.max(...x) + marge - x0, Math.max(...z) + marge - z0) / (N - 1);
    const libres = D.libres ?? [], pas = Math.max(4, Math.round(L / 360));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const px = x0 + i * this.maille, pz = z0 + j * this.maille;
      let p = 0, t = 0;
      const peser = (qx: number, qz: number, y: number, force: number) => { const d = (px - qx) ** 2 + (pz - qz) ** 2 + 4, w = force / (d * d * d); p += w; t += w * y; };
      for (let k = 0; k < L; k += pas) peser(x[k], z[k], a[k], 1);
      for (const [qx, qz, y] of libres) peser(qx, qz, y, 30);
      this.h[j * N + i] = t / p;
    }
    this.min = this.h.reduce((q, v) => Math.min(q, v), Infinity);
  }

  lire(x: number, z: number) {
    const { N } = Relief, u = borner((x - this.x0) / this.maille, 0, N - 1.001), v = borner((z - this.z0) / this.maille, 0, N - 1.001);
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * N + i, h = this.h;
    return (h[o] * (1 - f) + h[o + 1] * f) * (1 - g) + (h[o + N] * (1 - f) + h[o + N + 1] * f) * g;
  }
}

/** Boucle échantillonnée tous les mètres. Avant = (sin cap, cos cap), gauche = +X quand cap = 0. */
export class Piste {
  readonly n: number;
  readonly longueur: number;
  readonly pas: number;
  readonly demiLargeur: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** Positive quand la piste tourne à gauche. */
  readonly courbure: Float64Array;
  readonly pente: Float64Array;
  /** Terrain en relief ; absent sur un circuit plat. */
  readonly relief: Relief | null;

  constructor(readonly definition: DefinitionPiste) {
    const courbe = new CatmullRomCurve3(definition.points.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
    courbe.arcLengthDivisions = 4000;
    this.longueur = courbe.getLength();
    this.n = Math.round(this.longueur);
    this.pas = this.longueur / this.n;
    this.demiLargeur = definition.largeur / 2;
    const n = this.n;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.courbure = new Float64Array(n);
    const p = new Vector3();
    for (let i = 0; i < n; i++) {
      courbe.getPointAt(i / n, p);
      this.x[i] = p.x;
      this.z[i] = p.z;
    }
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz);
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    const brute = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 2) % n, b = (i + 2) % n;
      const sinus = this.tz[a] * this.tx[b] - this.tx[a] * this.tz[b];
      brute[i] = Math.asin(borner(sinus, -1, 1)) / (4 * this.pas);
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = -4; k <= 4; k++) s += brute[(i + k + n) % n];
      this.courbure[i] = s / 9;
    }
    this.pente = new Float64Array(n);
    this.relief = definition.points.some((q) => q[2]) ? new Relief(this, courbe) : null;
    if (this.relief) for (let i = 0; i < n; i++) {
      const a = (i + n - 4) % n, b = (i + 4) % n;
      this.pente[i] = (this.hauteur(this.x[b], this.z[b]) - this.hauteur(this.x[a], this.z[a])) / (8 * this.pas);
    }
  }

  /** Réglages de l'aspiration sur ce circuit. */
  get aspiration() { return this.definition.rapide ? CONFIG.echos.aspirationRapide : CONFIG.echos.aspiration; }

  /** Part de tunnel à cette distance : 0 dehors, 1 bien à l'intérieur. */
  tunnel(d: number) {
    let t = 0;
    for (const [a, b] of this.definition.rapide?.tunnels ?? []) t = Math.max(t, lisser(a - 6, a + 10, d) * lisser(b + 6, b - 10, d));
    return t;
  }

  /** Altitude du sol. */
  hauteur(x: number, z: number) { return this.relief ? this.relief.lire(x, z) : 0; }

  /** Repère un point. Avec un indice précédent, la recherche reste locale (rapide et sans saut). */
  reperer(x: number, z: number, indice = -1): Reperage {
    const { n } = this;
    let meilleur = 0, d2 = Infinity;
    const debut = indice < 0 ? 0 : indice - 14, fin = indice < 0 ? n : indice + 15;
    for (let k = debut; k < fin; k++) {
      const i = ((k % n) + n) % n;
      const dx = x - this.x[i], dz = z - this.z[i];
      const d = dx * dx + dz * dz;
      if (d < d2) { d2 = d; meilleur = i; }
    }
    const i = meilleur;
    const dx = x - this.x[i], dz = z - this.z[i];
    const t = borner((dx * this.tx[i] + dz * this.tz[i]) / this.pas, -0.5, 0.5);
    const j = t >= 0 ? (i + 1) % n : (i + n - 1) % n;
    const f = Math.abs(t);
    let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    let tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const l = Math.hypot(tx, tz);
    tx /= l; tz /= l;
    const cx = this.x[i] + (this.x[j] - this.x[i]) * f, cz = this.z[i] + (this.z[j] - this.z[i]) * f;
    return {
      indice: i,
      distance: (((i + t) * this.pas) % this.longueur + this.longueur) % this.longueur,
      ecart: (x - cx) * tz - (z - cz) * tx,
      cap: Math.atan2(tx, tz),
      courbure: this.courbure[i],
      pente: this.pente[i],
    };
  }

  /** Point à une distance et un écart donnés. */
  point(distance: number, ecart: number, cible = new Vector3()): Vector3 {
    const f = (((distance / this.pas) % this.n) + this.n) % this.n;
    const i = Math.floor(f) % this.n, j = (i + 1) % this.n, t = f - Math.floor(f);
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * t, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * t;
    return cible.set(
      this.x[i] + (this.x[j] - this.x[i]) * t + tz * ecart, 0,
      this.z[i] + (this.z[j] - this.z[i]) * t - tx * ecart,
    );
  }
}

/** Le quai longe toute la ligne droite, côté droit (x négatif). */
export const SEINE = { rive: -17.6, autreRive: -132, niveau: -1.6, pont: 62, pontDemi: 7 };

/** Grandes courbes, épingle, enchaînement gauche-droite. */
export const PISTE_ESSAI: DefinitionPiste = {
  cle: 'Piste d’essai',
  nom: 'Quais de Seine',
  resume: 'Le long du fleuve. Équilibré.',
  largeur: 17, sol: 'bitume', quai: true,
  points: [
    [0, 0], [0, 155], [30, 236], [108, 268], [184, 222], [205, 132], [250, 62], [330, 48],
    [388, -12], [368, -95], [290, -125], [215, -92], [150, -112], [118, -202], [46, -230], [0, -150],
  ],
};

/** La butte : lacets en montée, place au sommet, longue descente avec vue, enchaînement serré en bas. */
export const MONTMARTRE: DefinitionPiste = {
  cle: 'montmartre', accueil: { distance: 232, vers: [253, 80] },
  nom: 'Montmartre',
  resume: 'Lacets, montées et pavés. Pour le drift.',
  largeur: 18, sol: 'paves',
  points: [
    [0, 0, 0], [0, 105, 0], [28, 152, 1.5], [82, 152, 7], [110, 108, 12], [103, 50, 18], [133, 8, 22], [184, 10, 25], [204, 58, 28],
    [198, 120, 33], [234, 166, 36], [290, 156, 36], [312, 105, 33], [304, 30, 24], [308, -40, 15], [277, -96, 9], [216, -108, 9.5],
    [178, -72, 11], [138, -54, 9], [100, -84, 5], [75, -132, 2], [25, -140, 0], [0, -92, 0],
  ],
  libres: [[395, 60, -4], [395, 0, -6], [390, -60, -6], [395, 130, 0], [380, 200, 4], [252, 72, 37], [155, 72, 22]],
  // Basilique, vignes, moulin, belvédère, puis escaliers de rue
  reserves: [
    [222, 34, 286, 142], [120, 26, 188, 130], [-24, 168, 16, 212], [320, -44, 372, 128],
    [-52, 50, -14, 74], [52, 168, 82, 204], [234, 176, 262, 212], [112, -146, 146, -98],
  ],
};

/** Le grand anneau : pointe sur la ligne droite, long tunnel en courbe, deux sorties serrées pour le drift. */
export const PERIPHERIQUE: DefinitionPiste = {
  cle: 'peripherique', accueil: { distance: 1390, vers: [648, 182] }, nom: 'Périphérique',
  resume: 'Tunnels et pleine vitesse. Pour l’aspiration.',
  largeur: 21, sol: 'bitume',
  points: [
    [0, -40, 7], [0, 120, 7], [0, 290, 6], [10, 425, 2], [58, 548, -3], [155, 632, -5], [285, 655, -5], [398, 603, -3], [468, 495, 1], [500, 370, 4],
    [558, 266, 5], [630, 204, 5], [664, 138, 4], [646, 86, 3], [598, 66, 2], [530, 72, 1], [415, 84, -3], [295, 56, -4], [205, -24, -4], [166, -130, 0], [150, -230, 2],
    [136, -298, 3], [112, -345, 3], [68, -361, 3], [28, -337, 3], [6, -276, 3], [0, -190, 4],
  ],
  libres: [[-120, 0, -5], [-120, 180, -5], [-110, -150, -3], [150, 250, -3], [300, 350, -4], [620, 430, -2], [740, 60, -3], [330, -180, -3]],
  rapide: { tunnels: [[610, 960], [1890, 2090]], ponts: [{ d: 265, metro: true }, { d: 1235 }, { d: 1745 }] },
};

/** Lieux du circuit de la tour : axe et rayon au sol de la tour, rives et niveau de l'eau, axes des deux ponts. */
export const PARVIS = { x: 0, z: 330, demi: 41, rive0: 108, rive1: 214, eau: -6, ponts: [0, 116] } as const;

/** Descente du Trocadéro, pont, passage entre les pieds, longue courbe du Champ-de-Mars, quai, second pont, remontée. */
export const TOUR_EIFFEL: DefinitionPiste = {
  cle: 'tour-eiffel', nom: 'Tour Eiffel', tour: true, defiDepuis: '2026-12-29',
  resume: 'Deux ponts, et la tour au-dessus de vous.',
  largeur: 20, sol: 'bitume', accueil: { distance: -150, vers: [PARVIS.x, PARVIS.z] },
  // Aller dans l'axe, retour en serpentant face à la tour : elle reste à l'image pendant la moitié du tour
  points: [
    [0, 0, 8], [0, 60, 3], [0, 108, 0], [0, 214, 0], [0, 330, 0], [-25, 447, 0], [-51, 601, 0], [-44, 687, 0], [-14, 774, 0], [17, 823, 0],
    [49, 822, 0], [122, 675, 0], [133, 653, 0], [152, 531, 0], [124, 496, 0], [121, 409, 0], [83, 335, 0], [114, 263, 0], [116, 214, 0], [116, 160, 0],
    [116, 108, 0], [116, 39, 4], [117, 1, 7], [122, -50, 11], [122, -170, 15], [102, -232, 15], [58, -258, 15], [16, -236, 15], [0, -184, 15], [0, -124, 14], [0, -60, 12],
  ],
  libres: [[-150, 100, 0], [-150, 220, 0], [58, 100, 0], [260, 100, 0], [260, 180, 0], [58, 30, 4], [58, -60, 12], [-90, -20, 7], [240, -40, 9], [-120, -160, 13], [40, 560, 0], [40, 700, 0]],
  // Berges, jardins du Trocadéro, parvis, pelouse du Champ-de-Mars
  reserves: [[-900, 78, 900, 226], [-100, -215, 104, 90], [-75, 226, 84, 430], [-40, 420, 118, 790]],
};

export const CIRCUITS: readonly DefinitionPiste[] = [PISTE_ESSAI, MONTMARTRE, PERIPHERIQUE, TOUR_EIFFEL];
