import { CONFIG } from '../config';
import { borner } from '../coeur/maths';
import type { Commandes } from '../conduite/vehicule';

const el = (id: string) => document.getElementById(id)!;
type Action = 'drift' | 'nitro' | 'frein';

/** Petit écran tactile (téléphone), quelle que soit son orientation. */
export const telephone = () => matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;

/**
 * Conduite au doigt. Pouce gauche : on pose où l'on veut puis on glisse, la direction est progressive.
 * Pouce droit : drift, nitro et frein ; il passe de l'un à l'autre sans se lever. L'accélération est automatique.
 */
export class Tactile {
  private direction = 0;
  private pouce: { id: number; x: number } | null = null;
  private readonly appuis = new Map<number, Action | null>();
  private readonly boutons = [...document.querySelectorAll<HTMLElement>('#tactile [data-action]')];
  private readonly nitro = el('nitro-doigt');
  private nitroAvant = '';

  constructor() {
    if (matchMedia('(pointer: coarse)').matches) this.activer(true);
    // Un doigt affiche les commandes ; une touche de conduite les retire (ordinateur à écran tactile)
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.activer(true); }, true);
    addEventListener('keydown', (e) => { if (/^(Arrow|Key[WASD]|Space|Shift)/.test(e.code)) this.activer(false); });
    const zone = el('tactile'), guide = el('volant');
    const viser = (e: PointerEvent) => {
      const x = e.clientX, y = e.clientY;
      let meilleur: Action | null = null, d = 34;
      for (const b of this.boutons) {
        const r = b.getBoundingClientRect(), ecart = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (ecart < d) { d = ecart; meilleur = b.dataset.action as Action; }
      }
      this.appuis.set(e.pointerId, meilleur);
      this.montrer();
    };
    const tourner = (x: number) => {
      const T = CONFIG.tactile, p = this.pouce!;
      // Au-delà de la butée, l'origine suit le doigt : contre-braquer répond tout de suite
      p.x = borner(p.x, x - T.course, x + T.course);
      const k = (x - p.x) / T.course, a = Math.max(0, (Math.abs(k) - T.zoneMorte) / (1 - T.zoneMorte));
      this.direction = -Math.sign(k) * a ** T.douceur;
      guide.style.setProperty('--k', k.toFixed(3));
      guide.style.left = `${p.x}px`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('#bouton-pause')) return;
      e.preventDefault();
      try { zone.setPointerCapture(e.pointerId); } catch { /* doigt déjà levé */ }
      if (e.clientX < innerWidth / 2) {
        if (this.pouce) return;
        this.pouce = { id: e.pointerId, x: e.clientX };
        guide.style.top = `${e.clientY}px`;
        guide.classList.add('tenu');
        tourner(e.clientX);
      } else viser(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.pouce?.id) tourner(e.clientX); else if (this.appuis.has(e.pointerId)) viser(e); });
    const lever = (e: PointerEvent) => {
      if (e.pointerId === this.pouce?.id) this.lacher();
      if (this.appuis.delete(e.pointerId)) this.montrer();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, lever);
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.relacher());
  }

  get actif() { return document.body.classList.contains('tactile'); }

  private activer(oui: boolean) {
    if (oui === this.actif) return;
    document.body.classList.toggle('tactile', oui);
    this.relacher();
  }

  private lacher() {
    this.pouce = null;
    this.direction = 0;
    const g = el('volant');
    g.classList.remove('tenu');
    g.style.left = g.style.top = '';
    g.style.setProperty('--k', '0');
  }
  /** Oublie tous les doigts : pause, appel, changement d'écran. */
  relacher() { this.lacher(); this.appuis.clear(); this.montrer(); }

  private tenu(a: Action) { for (const x of this.appuis.values()) if (x === a) return true; return false; }
  private montrer() { for (const b of this.boutons) b.classList.toggle('tenu', this.tenu(b.dataset.action as Action)); }

  /** Niveau de nitro, affiché dans son bouton. */
  jauge(n: number, active: boolean) {
    const t = n.toFixed(2) + active;
    if (t === this.nitroAvant) return;
    this.nitroAvant = t;
    this.nitro.style.setProperty('--niveau', n.toFixed(2));
    this.nitro.classList.toggle('prete', n > CONFIG.conduite.nitro.seuilDeclenchement);
  }

  lire(): Commandes {
    const frein = this.tenu('frein') ? 1 : 0;
    return { direction: this.direction, gaz: frein ? 0 : 1, frein, drift: this.tenu('drift'), nitro: this.tenu('nitro') };
  }
}
