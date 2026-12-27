import { CONFIG } from '../config';
import { borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import type { Course, Evenement } from '../course/course';
import type { Records } from '../course/records';
import type { Releve } from '../course/releve';
import type { Piste } from '../monde/piste';
import { Carte } from './carte';

const el = (id: string) => document.getElementById(id)!;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** 83,456 s devient « 1:23,456 ». */
export function duree(s: number, decimales = 3) {
  const u = 10 ** decimales, n = Math.round(s * u), m = Math.floor(n / (60 * u)), r = (n - m * 60 * u) / u;
  const t = r.toFixed(decimales).replace('.', ',');
  return m ? `${m}:${t.padStart(decimales ? 3 + decimales : 2, '0')}` : t;
}
export const ecart = (s: number, decimales = 2) => `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(decimales).replace('.', ',')}`;

/** Écrit dans la page seulement quand le texte change : le navigateur ne recalcule rien d'inutile. */
class Texte {
  private avant: string;
  constructor(readonly noeud: HTMLElement) { this.avant = noeud.textContent ?? ''; }
  set(t: string) { if (t !== this.avant) this.noeud.textContent = this.avant = t; }
}

/** Tout l'affichage de course : tours, chrono, écart, alertes, récompenses et écran de fin. */
export class Affichage {
  private readonly tour = new Texte(el('tour'));
  private readonly chrono = new Texte(el('chrono'));
  private readonly meilleur = new Texte(el('meilleur'));
  private readonly ecartVif = new Texte(el('ecart'));
  private readonly alerte = el('alerte');
  private readonly alerteNom = new Texte(document.querySelector<HTMLElement>('#alerte span')!);
  private readonly alerteTexte = new Texte(el('alerte-texte'));
  private readonly aspiration = el('aspiration');
  private readonly jauge = el('aspiration-niveau');
  private readonly nomAspiration = el('aspiration-nom');
  private readonly recompense = el('recompense');
  private readonly serie = new Texte(el('serie'));
  private readonly message = el('message');
  private readonly messageTitre = new Texte(el('message-titre'));
  private readonly messageTexte = new Texte(el('message-texte'));
  private readonly contresens = el('contresens');
  private readonly fin = el('fin');
  private readonly carte: Carte;
  private dureeMessage = 0;
  private dureeRecompense = 0;
  /** Record de course connu avant l'arrivée, pour afficher l'écart. */
  private ancienRecord: number | null = null;

  constructor(private readonly course: Course, private readonly records: Records, piste: Piste) {
    this.carte = new Carte(el('carte') as HTMLCanvasElement, piste);
  }

  reinitialiser() {
    this.dureeMessage = this.dureeRecompense = 0;
    this.ancienRecord = this.records.course;
  }

  /** Remet une animation CSS à son début. */
  private relancer(n: HTMLElement) { n.classList.remove('visible'); void n.offsetWidth; n.classList.add('visible'); }

  private annoncer(titre: string, texte: string, couleur: string, s: number) {
    this.messageTitre.set(titre);
    this.messageTexte.set(texte);
    this.message.style.setProperty('--c', couleur);
    this.message.classList.remove('decompte');
    this.relancer(this.message);
    this.dureeMessage = s;
  }

  evenement(e: Evenement) {
    if (e.type === 'depart') this.annoncer('Chrono lancé', `${CONFIG.course.tours} tours`, '#fff', 1.4);
    else if (e.type === 'tour' && e.numero < CONFIG.course.tours) {
      this.annoncer(duree(e.temps), e.ecart === null ? `Tour ${e.numero}` : `Tour ${e.numero} : ${ecart(e.ecart)} s${e.record ? ', meilleur tour' : ''}`, hex(CONFIG.echos.couleurs[e.numero - 1]), 2.6);
    } else if (e.type === 'frolement') {
      const rang = Math.min(e.serie, 4);
      this.serie.set(e.serie > 1 ? `×${e.serie}` : 'Frôlement');
      this.recompense.dataset.rang = String(rang);
      if (rang > 1) { const l = el('lueur'); l.style.setProperty('--c', hex(e.echo.couleur)); l.style.setProperty('--f', String((rang - 1) / 3)); this.relancer(l); }
      this.recompense.style.setProperty('--c', hex(e.echo.couleur));
      this.relancer(this.recompense);
      this.dureeRecompense = 1.4 + .2 * rang;
      this.dureeMessage = 0;
    } else if (e.type === 'choc') {
      this.dureeRecompense = 0;
      this.annoncer('Collision', `−${Math.round(e.perte * 3.6)} km/h`, '#ff5a5a', 1.1);
    } else if (e.type === 'fin') this.annoncer(duree(this.course.total), 'Course terminée', '#fff', CONFIG.cinema.arrivee);
  }

  /** `dt` : temps réel, insensible au ralenti. */
  mettreAJour(v: Vehicule, dt: number) {
    const c = this.course, elan = c.phase === 'elan';
    this.tour.set(`${Math.min(c.tour, CONFIG.course.tours)}/${CONFIG.course.tours}`);
    this.chrono.set(c.phase === 'fin' ? duree(c.total) : elan ? '0,00' : duree(c.temps, 2));
    this.meilleur.set(this.records.tour ? duree(this.records.tour.temps) : '–');
    const d = c.ecart;
    this.ecartVif.set(d === null ? '' : ecart(d));
    this.ecartVif.noeud.className = d === null ? '' : d < 0 ? 'avance' : 'retard';

    if ((this.dureeMessage -= dt) <= 0) this.message.classList.remove('visible');
    if ((this.dureeRecompense -= dt) <= 0) this.recompense.classList.remove('visible');
    this.contresens.classList.toggle('visible', c.contresens && c.phase !== 'fin');

    // Un écho droit devant passe avant celui qui remonte derrière
    const devant = c.phase === 'course' ? c.obstacle : null, m = devant ?? (c.phase === 'course' ? c.menace : null);
    this.alerte.classList.toggle('visible', !!m);
    if (m) {
      this.alerteTexte.set(`${Math.max(1, Math.round(Math.abs(m.distance) - 4.4))} m`);
      this.alerte.style.setProperty('--c', hex(m.couleur));
      // Placée du côté où il arrive, d'autant plus vive qu'il est près
      const cote = -(m.pose.ecart - v.repere.ecart);
      this.alerte.style.transform = `translateX(${(borner(cote / 7, -1, 1) * 17).toFixed(1)}vw)`;
      this.alerte.style.setProperty('--force', devant ? '1' : borner(1.15 + m.distance / 60, .35, 1).toFixed(2));
      this.alerte.classList.toggle('devant', !!devant);
      this.alerteNom.set(devant ? 'Écho devant' : 'Écho derrière');
    }
    this.aspiration.classList.toggle('visible', v.aspiration > .04);
    this.jauge.style.transform = `scaleX(${v.aspiration.toFixed(2)})`;
    const nom = c.elan > 0 ? 'Élan' : 'Aspiration';
    if (this.nomAspiration.textContent !== nom) this.nomAspiration.textContent = nom;
    this.aspiration.classList.toggle('elan', c.elan > 0);
    if (c.aspire) this.aspiration.style.setProperty('--c', hex(c.aspire.couleur));
    this.carte.mettreAJour(c, v, dt);
  }

  /** Compte à rebours : 3, 2, 1, partez. */
  decompte(n: number) {
    this.annoncer(n > 0 ? String(n) : 'Partez', '', n > 0 ? '#fff' : 'var(--neon)', n > 0 ? CONFIG.cinema.decompte : .7);
    this.message.classList.add('decompte');
  }

  /** Passage par le noir entre deux scènes. */
  voiler() { this.relancer(el('voile')); }

  fermerFin() { this.fin.hidden = true; }

  afficherFin(r0: Releve) {
    const c = this.course, mini = Math.min(...c.tours);
    el('fin-total').textContent = duree(c.total);
    const r = this.ancienRecord;
    el('fin-ecart').textContent = r === null ? 'Premier temps enregistré' : c.total < r ? `Nouveau record : ${ecart(c.total - r)} s` : `${ecart(c.total - r)} s sur votre record (${duree(r)})`;
    el('fin-ecart').className = r === null || c.total < r ? 'avance' : '';
    const liste = el('fin-tours');
    liste.replaceChildren(...c.tours.map((t, i) => {
      const li = document.createElement('li'), n = document.createElement('span'), s = document.createElement('strong'), b = document.createElement('i');
      n.textContent = `Tour ${i + 1}`;
      s.textContent = duree(t);
      b.textContent = t === mini ? 'meilleur tour' : ecart(t - mini);
      li.className = t === mini ? 'mini' : '';
      li.style.setProperty('--c', i < 4 ? hex(CONFIG.echos.couleurs[i]) : '#fff');
      li.append(n, s, b);
      return li;
    }));
    el('fin-frolements').textContent = String(c.frolements);
    el('fin-serie').textContent = c.meilleureSerie ? `×${c.meilleureSerie}` : '–';
    el('fin-chocs').textContent = String(c.chocs);
    el('fin-vitesse').textContent = String(Math.round(r0.vmax));
    el('fin-drift').textContent = `${r0.drift.toFixed(1).replace('.', ',')} s`;
    this.fin.hidden = false;
    el('rejouer').focus();
  }
}
