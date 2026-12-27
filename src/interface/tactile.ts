import { CONFIG } from '../config';
import { braquage, type Sensibilite } from '../coeur/direction';
import { borner } from '../coeur/maths';
import type { Commandes } from '../conduite/vehicule';
import { Inclinaison, type Acces } from './inclinaison';

const el = (id: string) => document.getElementById(id)!;
type Action = 'drift' | 'nitro' | 'frein';
export type Mode = 'joystick' | 'incliner';

/**
 * Conduite au doigt. À gauche, un joystick rond : il se place sous le pouce, et seul le mouvement horizontal compte.
 * En option, on incline le téléphone comme un volant. À droite : drift, nitro et frein ; le pouce passe de l'un à l'autre
 * sans se lever. L'accélération est automatique.
 */
export class Tactile {
  mode: Mode = 'joystick';
  sensibilite: Sensibilite = 'normale';
  readonly capteur = new Inclinaison();
  /** Vitesse (m/s) et drift de la voiture : la direction s'y adapte. */
  voiture = () => ({ vitesse: 0, drift: 0 });
  private pouce: { id: number; x: number; y: number } | null = null;
  /** Geste du pouce, de -1 (à fond à gauche) à 1 (à fond à droite). */
  private geste = 0;
  /** Direction et instant du lâcher : les roues se redressent en douceur. */
  private lache = { direction: 0, instant: 0 };
  private readonly appuis = new Map<number, Action | null>();
  private readonly boutons = [...document.querySelectorAll<HTMLElement>('#tactile [data-action]')];
  private readonly nitro = el('nitro-doigt');
  private readonly joystick = el('joystick');
  private nitroAvant = '';

  constructor() {
    this.lireReglages();
    if (matchMedia('(pointer: coarse)').matches) this.activer(true);
    // Un doigt affiche les commandes ; une touche de conduite les retire (ordinateur à écran tactile)
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.activer(true); }, true);
    addEventListener('keydown', (e) => { if (/^(Arrow|Key[WASD]|Space|Shift)/.test(e.code)) this.activer(false); });
    const zone = el('tactile'), { joystick } = this;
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
    const tourner = (e: PointerEvent) => {
      const { course, debord } = CONFIG.tactile, p = this.pouce!;
      // Loin hors du cercle, le joystick suit le pouce : revenir de l'autre côté répond tout de suite
      p.x = borner(p.x, e.clientX - course * debord, e.clientX + course * debord);
      const x = borner((e.clientX - p.x) / course, -1, 1), h = Math.sqrt(1 - x * x);
      this.geste = (e.clientX - p.x) / course;
      joystick.style.left = `${p.x}px`;
      joystick.style.setProperty('--x', `${(x * course).toFixed(1)}px`);
      joystick.style.setProperty('--y', `${(borner((e.clientY - p.y) / course, -h, h) * course).toFixed(1)}px`);
    };
    zone.addEventListener('pointerdown', (e) => {
      const cible = e.target as HTMLElement;
      if (cible.closest('#bouton-pause')) return;
      e.preventDefault();
      try { zone.setPointerCapture(e.pointerId); } catch { /* doigt déjà levé */ }
      if (e.clientX < innerWidth / 2 && !cible.closest('[data-action]')) {
        if (this.pouce || this.mode !== 'joystick') return;
        this.pouce = { id: e.pointerId, x: e.clientX, y: e.clientY };
        joystick.style.top = `${e.clientY}px`;
        joystick.classList.add('tenu');
        tourner(e);
      } else viser(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.pouce?.id) tourner(e); else if (this.appuis.has(e.pointerId)) viser(e); });
    const lever = (e: PointerEvent) => {
      if (e.pointerId === this.pouce?.id) { this.lache = { direction: this.doser(this.geste), instant: performance.now() }; this.lacher(); }
      if (this.appuis.delete(e.pointerId)) this.montrer();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, lever);
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
    // Ni défilement, ni zoom, ni retour en arrière par le bord de l'écran pendant la conduite
    for (const t of ['touchstart', 'touchmove'] as const) zone.addEventListener(t, (e) => { if (e.cancelable && !(e.target as HTMLElement).closest('#bouton-pause')) e.preventDefault(); }, { passive: false });
    for (const t of ['gesturestart', 'dblclick'] as const) document.addEventListener(t, (e) => { if (this.actif) e.preventDefault(); }, { passive: false });
    addEventListener('blur', () => this.relacher());
  }

  get actif() { return document.body.classList.contains('tactile'); }

  private lireReglages() {
    try {
      const r = JSON.parse(localStorage.getItem(CONFIG.tactile.cle) ?? '{}') as { mode?: string; sensibilite?: string };
      if (r.mode === 'incliner') this.mode = r.mode;
      if (r.sensibilite && Object.hasOwn(CONFIG.tactile.sensibilites, r.sensibilite)) this.sensibilite = r.sensibilite as Sensibilite;
    } catch { /* stockage refusé ou abîmé */ }
    this.appliquer();
  }
  private appliquer() { document.body.classList.toggle('incliner', this.mode === 'incliner'); }

  regler(r: { mode?: Mode; sensibilite?: Sensibilite }) {
    Object.assign(this, r);
    this.relacher();
    this.appliquer();
    try { localStorage.setItem(CONFIG.tactile.cle, JSON.stringify({ mode: this.mode, sensibilite: this.sensibilite })); } catch { /* stockage refusé */ }
  }

  /** Change de mode. À appeler pendant un appui ; si le capteur manque, on revient au joystick. */
  async choisir(mode: Mode): Promise<Acces> {
    if (mode === 'joystick') { this.regler({ mode }); this.capteur.arreter(); return 'pret'; }
    const acces = await this.capteur.demarrer();
    if (acces === 'pret') this.capteur.recentrer();
    this.regler({ mode: acces === 'pret' ? mode : 'joystick' });
    return acces;
  }
  /** Mode mémorisé, mais capteur pas encore ouvert depuis le chargement de la page. */
  get aPreparer() { return this.actif && this.mode === 'incliner' && !this.capteur.pret; }

  private activer(oui: boolean) {
    if (oui === this.actif) return;
    document.body.classList.toggle('tactile', oui);
    this.relacher();
  }

  private lacher() {
    this.pouce = null;
    this.geste = 0;
    const j = this.joystick;
    j.classList.remove('tenu');
    j.style.left = j.style.top = '';
    j.style.setProperty('--x', '0px');
    j.style.setProperty('--y', '0px');
  }
  /** Oublie tous les doigts : pause, appel, changement d'écran. */
  relacher() { this.lacher(); this.lache.direction = 0; this.appuis.clear(); this.montrer(); }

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

  private doser(k: number) { const v = this.voiture(); return braquage(k, v.vitesse, v.drift !== 0 || this.tenu('drift'), this.sensibilite); }

  private get direction() {
    if (this.mode === 'incliner') return this.doser(this.capteur.geste);
    if (this.pouce) return this.doser(this.geste);
    return this.lache.direction && this.lache.direction * Math.max(0, 1 - (performance.now() - this.lache.instant) / 1000 / CONFIG.tactile.retour);
  }

  lire(): Commandes {
    const frein = this.tenu('frein') ? 1 : 0;
    return { direction: this.direction, gaz: frein ? 0 : 1, frein, drift: this.tenu('drift'), nitro: this.tenu('nitro') };
  }
}
