import { CONFIG } from '../config';
import { CIRCUITS } from '../monde/piste';
import { somme, type CourseFaite, type TourReleve } from './releve';

const CHAMPS: readonly (keyof TourReleve)[] = ['temps', 'vmax', 'drift', 'drifts', 'long', 'frolements', 'chocs'];
const valable = (c: CourseFaite) => !!c && c.date > 0 && c.distance > 0 && Number.isFinite(c.serie) && CIRCUITS.some((d) => d.cle === c.circuit) && Object.hasOwn(CONFIG.voitures, c.voiture)
  && Array.isArray(c.tours) && c.tours.length > 0 && c.tours.every((t) => !!t && CHAMPS.every((k) => Number.isFinite(t[k]) && t[k] >= 0));

export const total = (c: CourseFaite) => somme(c.tours, (t) => t.temps);
export const nomCircuit = (cle: string) => CIRCUITS.find((d) => d.cle === cle)?.nom ?? cle;

/** Courses terminées, de la plus récente à la plus ancienne, gardées dans ce navigateur. */
export class Historique {
  courses: CourseFaite[] = [];

  constructor(private readonly garder = true) {
    if (!garder) return;
    try {
      const d = JSON.parse(localStorage.getItem(CONFIG.statistiques.cle) ?? '[]');
      if (Array.isArray(d)) this.courses = d.filter(valable);
    } catch { /* stockage absent ou illisible */ }
  }

  ajouter(c: CourseFaite) {
    if (!this.garder) return;
    this.courses = [c, ...this.courses].slice(0, CONFIG.statistiques.coursesGardees);
    try { localStorage.setItem(CONFIG.statistiques.cle, JSON.stringify(this.courses)); } catch { /* stockage refusé ou plein */ }
  }

  get bilan() {
    const c = this.courses, tours = c.flatMap((x) => x.tours);
    return {
      courses: c.length, distance: somme(c, (x) => x.distance), temps: somme(tours, (t) => t.temps), vmax: Math.max(0, ...tours.map((t) => t.vmax)),
      drift: somme(tours, (t) => t.drift), long: Math.max(0, ...tours.map((t) => t.long)), frolements: somme(tours, (t) => t.frolements),
    };
  }

  /** Une ligne par tour, au format attendu par un tableur français : points-virgules et virgules décimales. */
  csv() {
    const n = (x: number, d = 0) => x.toFixed(d).replace('.', ','), deux = (x: number) => String(x).padStart(2, '0');
    const lignes = ['Date;Heure;Circuit;Voiture;Défi du jour;Tour;Temps (s);Vitesse max (km/h);Drift (s);Drifts;Plus long drift (s);Frôlements;Collisions;Course totale (s)'];
    for (const c of [...this.courses].reverse()) {
      const d = new Date(c.date);
      const debut = [`${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`, `${deux(d.getHours())}:${deux(d.getMinutes())}`, nomCircuit(c.circuit), CONFIG.voitures[c.voiture].nom, c.defi ? 'oui' : 'non'];
      c.tours.forEach((t, i) => lignes.push([...debut, i + 1, n(t.temps, 3), n(t.vmax), n(t.drift, 2), t.drifts, n(t.long, 2), t.frolements, t.chocs, n(total(c), 3)].join(';')));
    }
    // La marque d'ordre des octets fait lire les accents correctement par les tableurs
    return `\uFEFF${lignes.join('\r\n')}\r\n`;
  }
}
