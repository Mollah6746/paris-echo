import { CONFIG } from '../config';
import { chronometre, cleJour, defiDuJour, rang, RANGS, valeur, type Defi, type Genre } from '../course/defi';
import { somme } from '../course/releve';
import type { Partage } from '../course/partage';
import type { Epreuve, Jeu } from '../jeu';
import { duree, ecart } from './affichage';

const el = (id: string) => document.getElementById(id)!;
const element = (balise: string, texte = '', classe = '') => { const n = document.createElement(balise); n.textContent = texte; if (classe) n.className = classe; return n; };

/** Un palier ou un résultat, avec son unité. `court` : pour les pastilles. */
export function ecrire(g: Genre, v: number, court = false): string {
  if (g === 'temps') return duree(v, court ? 0 : 3);
  if (g === 'tour') return court ? `${String(v).replace('.', ',')} s` : `${duree(v)} s`;
  if (g === 'drift') return court ? `${v} s` : `${v.toFixed(1).replace('.', ',')} s`;
  if (g === 'serie') return `×${v}`;
  return court ? String(v) : `${v} frôlement${v > 1 ? 's' : ''}`;
}

/** Trois pastilles bronze, argent, or ; `r` : rang déjà obtenu. */
function medailles(d: Defi, r: number) {
  return d.paliers.map((p, i) => {
    const s = element('span', ecrire(d.genre, p, true), `medaille ${RANGS[i + 1]}${r > i ? ' gagnee' : ''}`);
    s.setAttribute('aria-label', `${RANGS[i + 1]} : ${ecrire(d.genre, p, true)}${r > i ? ', obtenu' : ''}`);
    return s;
  });
}

/** Défi du jour et temps reçu par un lien : cartes de l'accueil, rappel pendant la course, bilan à l'arrivée. */
export class EcranEpreuves {
  private defi: Defi = defiDuJour();
  private recu: Partage | null = null;
  private avant = '';
  private ancien: number | null = null;

  constructor(private readonly jeu: Jeu, lancer: (e: Epreuve) => void) {
    el('jour').addEventListener('click', () => { this.actualiser(); lancer({ circuit: this.defi.circuit, voiture: this.defi.voiture, defi: this.defi }); });
    el('relever').addEventListener('click', () => { const r = this.recu; if (r) lancer({ circuit: r.circuit, voiture: r.voiture, rival: r }); });
    el('ignorer').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); this.recevoir(null); });
    this.actualiser();
  }

  /** Relit la date et le meilleur résultat du jour. */
  actualiser() {
    if (this.defi.jour !== cleJour()) this.defi = defiDuJour();
    const d = this.defi, r = this.jeu.defis.lire(d.jour), suite = this.jeu.defis.suite();
    el('jour-titre').textContent = `${d.circuit.nom}, en ${CONFIG.voitures[d.voiture].nom}`;
    el('jour-objectif').textContent = CONFIG.defi.objectifs[d.genre].titre;
    el('jour-medailles').replaceChildren(...medailles(d, r?.rang ?? 0));
    el('jour-etat').textContent = [r ? `Votre résultat : ${ecrire(d.genre, r.valeur)}` : '', suite > 1 ? `${suite} jours d’affilée` : ''].filter(Boolean).join(', ');
  }

  /** Temps reçu par un lien : il prend la place du défi du jour. */
  recevoir(p: Partage | null | 'illisible') {
    this.recu = p === 'illisible' ? null : p;
    el('invitation').hidden = !p;
    el('jour').hidden = !!p;
    el('relever').hidden = !this.recu;
    if (p === 'illisible') { el('invitation-titre').textContent = 'Ce lien est incomplet'; el('invitation-texte').textContent = 'Demandez à la personne de vous le renvoyer.'; } else if (p) {
      el('invitation-titre').textContent = `${p.nom || 'On'} vous défie : ${duree(somme(p.tours, (t) => t))}`;
      el('invitation-texte').textContent = `${p.circuit.nom}, en ${CONFIG.voitures[p.voiture].nom}. Meilleur tour ${duree(Math.min(...p.tours))}`;
    }
    el('ignorer').textContent = this.recu ? 'Plus tard' : 'Fermer';
  }

  /** Meilleur résultat du jour avant cette course. */
  noter() { const e = this.jeu.epreuve; this.ancien = e?.defi ? this.jeu.defis.lire(e.defi.jour)?.valeur ?? null : null; }

  /** Ligne sous le chrono : où en est l'épreuve. */
  mettreAJour() {
    const e = this.jeu.epreuve, t = !e ? '' : e.defi ? this.progres(e.defi) : e.rival ? this.face(e.rival) : '';
    if (t !== this.avant) el('objectif').textContent = this.avant = t;
  }

  private progres(d: Defi) {
    const { course: c, releve: r } = this.jeu, v = valeur(d, c, r), k = rang(d, v);
    if (d.genre === 'temps') {
      const t = c.total + (c.phase === 'course' ? c.temps : 0), i = [2, 1, 0].find((x) => t <= d.paliers[x]);
      return i === undefined ? 'Défi : bronze manqué' : `Défi : ${RANGS[i + 1]} sous ${ecrire(d.genre, d.paliers[i], true)}`;
    }
    if (k === 3) return 'Défi : or obtenu';
    const but = `${RANGS[k + 1]} ${chronometre(d.genre) ? 'sous' : 'à'} ${ecrire(d.genre, d.paliers[k], true)}`;
    return `Défi : ${d.genre === 'drift' ? `${Math.floor(v ?? 0)} s, ` : d.genre === 'frolements' ? `${v}, ` : ''}${but}`;
  }

  private face(p: Partage) {
    const c = this.jeu.course, n = c.tours.length, nom = p.nom || 'Temps à battre';
    if (!n) return `${nom} : ${duree(somme(p.tours, (t) => t))}`;
    return `${nom} : ${ecart(c.total - somme(p.tours.slice(0, n), (t) => t))} s`;
  }

  /** Écran de résultats. */
  conclure() {
    const e = this.jeu.epreuve, zone = el('fin-epreuve'), c = this.jeu.course;
    zone.replaceChildren();
    zone.hidden = !e;
    if (e?.defi) {
      const d = e.defi, v = valeur(d, c, this.jeu.releve), k = rang(d, v);
      const titre = element('strong', k ? `Défi du jour : ${RANGS[k]}` : 'Défi du jour : pas encore de médaille', k ? RANGS[k] : ''), l = element('div', '', 'medailles');
      l.append(...medailles(d, k));
      const mieux = v !== null && this.ancien !== null && (chronometre(d.genre) ? v < this.ancien : v > this.ancien);
      zone.append(titre, l, element('p', v === null ? '' : `${ecrire(d.genre, v)}${mieux ? ', votre meilleur du jour' : this.ancien !== null ? `, record du jour ${ecrire(d.genre, this.ancien)}` : ''}`));
    } else if (e?.rival) {
      const t = Math.round((c.total - somme(e.rival.tours, (x) => x)) * 1000) / 1000, nom = e.rival.nom || 'le temps reçu';
      zone.append(element('strong', t < 0 ? 'Temps battu' : t ? 'Pas encore battu' : 'Temps égalé', t < 0 ? 'or' : ''), element('p', `${ecart(t, 3)} s sur ${nom}`));
    }
  }
}
