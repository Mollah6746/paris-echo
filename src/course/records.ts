import { CONFIG } from '../config';

export interface MeilleurTour { temps: number; /** Chrono tous les 10 m. */ reperes: number[] }

/** Meilleurs temps, gardés dans ce navigateur (sauf en démonstration). */
export class Records {
  tour: MeilleurTour | null = null;
  course: number | null = null;
  private readonly cle: string;

  constructor(piste: string, public garder = true) {
    this.cle = `${CONFIG.course.cle}:${piste}`;
    if (!garder) return;
    try {
      const d = JSON.parse(localStorage.getItem(this.cle) ?? 'null');
      if (d?.tour?.temps > 0 && Array.isArray(d.tour.reperes)) this.tour = d.tour;
      if (d?.course > 0) this.course = d.course;
    } catch { /* stockage absent ou illisible : on repart sans record */ }
  }

  proposerTour(t: MeilleurTour) {
    if (this.tour && t.temps >= this.tour.temps) return;
    this.tour = { temps: t.temps, reperes: t.reperes.map((x) => Math.round(x * 1000) / 1000) };
    this.ecrire();
  }

  proposerCourse(temps: number) {
    if (this.course !== null && temps >= this.course) return;
    this.course = temps;
    this.ecrire();
  }

  private ecrire() {
    if (!this.garder) return;
    try { localStorage.setItem(this.cle, JSON.stringify({ tour: this.tour, course: this.course })); } catch { /* stockage refusé */ }
  }
}
