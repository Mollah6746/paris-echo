import { CONFIG } from '../config';
import { cleJour } from '../course/defi';
import { nomCircuit, total, type Historique } from '../course/historique';
import { somme, type CourseFaite } from '../course/releve';
import { duree } from './affichage';
import { telecharger } from './partager';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const nombre = (x: number, d = 0) => x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** 4 083 s devient « 1 h 08 », 545 s devient « 9 min 05 ». */
const temps = (s: number) => { const m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, '0')}` : m ? `${m} min ${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s)} s`; };

/** Statistiques : chiffres cumulés, courses récentes détaillées tour par tour, export pour tableur. */
export class EcranStatistiques {
  private readonly fenetre = el<HTMLDialogElement>('statistiques');
  constructor(private readonly historique: Historique) {
    el('stats-fermer').addEventListener('click', () => this.fenetre.close());
    el('stats-export').addEventListener('click', () => telecharger(new Blob([this.historique.csv()], { type: 'text/csv;charset=utf-8' }), `paris-echo-statistiques-${cleJour()}.csv`));
  }

  ouvrir() {
    const h = this.historique, b = h.bilan, vide = !b.courses;
    el('stats-vide').hidden = !vide;
    el('stats-contenu').hidden = el('stats-export').hidden = vide;
    el('stats-totaux').replaceChildren(...([
      ['Courses', nombre(b.courses)], ['Distance', `${nombre(b.distance / 1000, 1)} km`], ['En piste', temps(b.temps)], ['Vitesse max', `${nombre(b.vmax)} km/h`],
      ['Drift cumulé', temps(b.drift)], ['Plus long drift', `${nombre(b.long, 1)} s`], ['Frôlements', nombre(b.frolements)],
    ] as const).map(([nom, v]) => { const d = document.createElement('div'), t = document.createElement('dt'), x = document.createElement('dd'); t.textContent = nom; x.textContent = v; d.append(t, x); return d; }));
    el('stats-courses').replaceChildren(...h.courses.slice(0, 40).map((c, i) => this.ligne(c, i === 0)));
    this.fenetre.showModal();
    el('stats-fermer').focus();
    this.fenetre.scrollTop = 0;
  }

  /** Une course : résumé toujours visible, tours au clic. */
  private ligne(c: CourseFaite, ouvert: boolean) {
    const n = document.createElement('details'), s = document.createElement('summary'), d = new Date(c.date);
    n.open = ouvert;
    const mot = (t: string, classe: string) => { const x = document.createElement('span'); x.textContent = t; x.className = classe; return x; };
    s.append(
      mot(d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), 'date'),
      mot(nomCircuit(c.circuit), 'circuit-nom'), mot(CONFIG.voitures[c.voiture].nom + (c.defi ? ', défi du jour' : ''), 'voiture-nom'), mot(duree(total(c)), 'total'),
    );
    const t = document.createElement('table'), tete = t.createTHead().insertRow(), corps = t.createTBody(), mini = Math.min(...c.tours.map((x) => x.temps));
    for (const x of ['Tour', 'Temps', 'Vitesse max', 'Drift', 'Frôlements', 'Collisions']) { const h = document.createElement('th'); h.scope = 'col'; h.textContent = x; tete.append(h); }
    c.tours.forEach((x, i) => {
      const r = corps.insertRow();
      r.style.setProperty('--c', i < 4 ? hex(CONFIG.echos.couleurs[i]) : '#fff');
      if (x.temps === mini) r.className = 'mini';
      for (const v of [String(i + 1), duree(x.temps), `${nombre(x.vmax)} km/h`, `${nombre(x.drift, 1)} s`, String(x.frolements), String(x.chocs)]) r.insertCell().textContent = v;
    });
    const p = document.createElement('p'), drifts = somme(c.tours, (x) => x.drifts);
    p.textContent = `${drifts} drift${drifts > 1 ? 's' : ''}, le plus long ${nombre(Math.max(...c.tours.map((x) => x.long)), 1)} s${c.serie > 1 ? `, meilleure série ×${c.serie}` : ''}`;
    n.append(s, t, p);
    return n;
  }
}
