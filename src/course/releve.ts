import { CONFIG, type CleVoiture } from '../config';
import type { Vehicule } from '../conduite/vehicule';
import type { Course } from './course';

/** Un tour mesuré : temps et drift en secondes, vitesse en km/h. */
export interface TourReleve { temps: number; vmax: number; drift: number; drifts: number; long: number; frolements: number; chocs: number }
/** Une course terminée. `date` : instant de l'arrivée ; `defi` : jour du défi relevé. */
export interface CourseFaite { date: number; circuit: string; voiture: CleVoiture; defi?: string; distance: number; serie: number; tours: TourReleve[] }

const vide = (): TourReleve => ({ temps: 0, vmax: 0, drift: 0, drifts: 0, long: 0, frolements: 0, chocs: 0 });
const arrondir = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
export const somme = <T>(l: readonly T[], f: (x: T) => number) => l.reduce((a, x) => a + f(x), 0);

/** Mesure la course en cours, tour par tour. */
export class Releve {
  readonly tours: TourReleve[] = [vide()];
  private duree = 0;
  private avant = { frolements: 0, chocs: 0 };

  /** À appeler après chaque pas de la course. */
  avancer(dt: number, v: Vehicule, c: Course) {
    if (c.phase === 'elan') return;
    // La ligne vient d'être franchie : le temps du tour bouclé est connu
    if (c.tours.length >= this.tours.length) {
      this.tours[this.tours.length - 1].temps = c.tours[this.tours.length - 1];
      if (c.phase === 'fin') return;
      this.tours.push(vide());
    }
    if (c.phase === 'fin') return;
    const t = this.tours[this.tours.length - 1];
    t.vmax = Math.max(t.vmax, v.vitesse * 3.6);
    if (v.drift) {
      const d = this.duree;
      this.duree += dt;
      t.drift += dt;
      t.long = Math.max(t.long, this.duree);
      // Un simple coup de volant ne compte pas
      if (d < CONFIG.statistiques.driftMin && this.duree >= CONFIG.statistiques.driftMin) t.drifts++;
    } else this.duree = 0;
    t.frolements += c.frolements - this.avant.frolements;
    t.chocs += c.chocs - this.avant.chocs;
    this.avant = { frolements: c.frolements, chocs: c.chocs };
  }

  get drift() { return somme(this.tours, (t) => t.drift); }
  get vmax() { return Math.max(...this.tours.map((t) => t.vmax)); }

  conclure(c: Course, circuit: string, voiture: CleVoiture, longueur: number, defi?: string, date = Date.now()): CourseFaite {
    return {
      date, circuit, voiture, ...(defi ? { defi } : {}), distance: Math.round(longueur * c.tours.length), serie: c.meilleureSerie,
      tours: this.tours.map((t) => ({ ...t, temps: arrondir(t.temps, 3), vmax: arrondir(t.vmax, 0), drift: arrondir(t.drift, 2), long: arrondir(t.long, 2) })),
    };
  }
}
