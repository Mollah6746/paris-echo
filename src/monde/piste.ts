import { CatmullRomCurve3, Vector3 } from 'three';
import { borner } from '../coeur/maths';

export interface DefinitionPiste {
  nom: string;
  largeur: number;
  /** Points de passage [x, z] d'une boucle fermée. */
  points: ReadonlyArray<readonly [number, number]>;
}

export interface Reperage {
  indice: number;
  /** Distance parcourue depuis la ligne de départ. */
  distance: number;
  /** Écart à l'axe, positif à gauche. */
  ecart: number;
  cap: number;
  courbure: number;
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
  }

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

/** Circuit d'essai de l'étape 1 : grandes courbes, épingle, enchaînement gauche-droite. */
/** Le quai longe toute la ligne droite, côté droit (x négatif). */
export const SEINE = { rive: -17.6, autreRive: -132, niveau: -1.6, pont: 62, pontDemi: 7 };

export const PISTE_ESSAI: DefinitionPiste = {
  nom: 'Piste d’essai',
  largeur: 17,
  points: [
    [0, 0], [0, 155], [30, 236], [108, 268], [184, 222], [205, 132], [250, 62], [330, 48],
    [388, -12], [368, -95], [290, -125], [215, -92], [150, -112], [118, -202], [46, -230], [0, -150],
  ],
};
