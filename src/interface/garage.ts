import { CONFIG, type CleVoiture, type Profil } from '../config';
import type { Jeu } from '../jeu';
import { CLES } from '../voiture/choix';
import type { Tenue } from '../voiture/voiture';
import { gestes } from './gestes';

const el = (id: string) => document.getElementById(id)!;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** Note de 0 à 1, tirée des vrais réglages de conduite ; `etendue` : écart qui ferait monter la jauge d'un demi-tour. */
const NOTES: readonly [string, (p: Profil) => number][] = [
  ['Vitesse', (p) => .6 + (p.vitesse - 1) * 11], ['Reprise', (p) => .6 + (p.acceleration - 1) * 3],
  ['Virages', (p) => .6 + (p.adherence - 1) * 4.5], ['Drift', (p) => .6 + (p.nitro - 1) * 1 + (p.drift - 1) * 2.2],
];

function bouton(texte: string, clic: () => void) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = texte;
  b.addEventListener('click', clic);
  return b;
}

/** Panneau du garage : voiture, peinture, finition et néons. Chaque choix s'applique aussitôt. */
export class EcranGarage {
  private readonly modeles: [CleVoiture, HTMLElement][];
  private readonly options: { genre: keyof Tenue; cle: string; b: HTMLElement }[] = [];
  private readonly jauges: HTMLElement[] = [];

  constructor(private readonly jeu: Jeu, fermer: () => void) {
    this.modeles = CLES.map((c) => [c, bouton(CONFIG.voitures[c].nom, () => this.changer(c))]);
    el('modeles').append(...this.modeles.map(([, b]) => b));
    for (const [nom] of NOTES) {
      const ligne = document.createElement('div'), t = document.createElement('dt'), d = document.createElement('dd'), i = document.createElement('i');
      t.textContent = nom;
      d.append(i); ligne.append(t, d);
      el('garage-notes').append(ligne);
      this.jauges.push(i);
    }
    const ajouter = (genre: keyof Tenue, zone: string, table: Record<string, { nom: string; couleur?: number }>) => {
      for (const [cle, x] of Object.entries(table)) {
        const b = bouton(x.couleur === undefined ? x.nom : '', () => { jeu.personnaliser(jeu.choix.voiture, { [genre]: cle }); this.actualiser(); });
        if (x.couleur !== undefined) { b.style.setProperty('--c', hex(x.couleur)); b.setAttribute('aria-label', x.nom); b.title = x.nom; }
        el(zone).append(b);
        this.options.push({ genre, cle, b });
      }
    };
    ajouter('peinture', 'peintures', CONFIG.peintures);
    ajouter('finition', 'finitions', CONFIG.finitions);
    ajouter('neon', 'neons', CONFIG.neons);
    el('fermer-garage').addEventListener('click', fermer);
    gestes(el('jeu'), () => jeu.etape === 'garage', (dx, dy) => jeu.tournerGarage(dx, dy), (k) => jeu.zoomerGarage(k));
    this.actualiser();
  }

  private changer(c: CleVoiture) { this.jeu.personnaliser(c); this.actualiser(); }
  voisine(sens: number) { this.changer(CLES[(CLES.indexOf(this.jeu.choix.voiture) + sens + CLES.length) % CLES.length]); }

  actualiser() {
    const { voiture, tenue, profil } = this.jeu.choix, V = CONFIG.voitures[voiture];
    el('garage-nom').textContent = V.nom;
    el('garage-resume').textContent = V.resume;
    for (const [c, b] of this.modeles) b.setAttribute('aria-pressed', String(c === voiture));
    for (const o of this.options) o.b.setAttribute('aria-pressed', String(tenue[o.genre] === o.cle));
    el('peinture-nom').textContent = CONFIG.peintures[tenue.peinture].nom;
    el('neon-nom').textContent = CONFIG.neons[tenue.neon].nom;
    NOTES.forEach(([, f], i) => { this.jauges[i].style.transform = `scaleX(${Math.min(1, Math.max(.08, f(profil))).toFixed(2)})`; });
  }
}
