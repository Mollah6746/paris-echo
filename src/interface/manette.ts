import { CONFIG } from '../config';
import { CONFORT } from '../coeur/confort';
import { doser, zoneNeutre, type Sensibilite } from '../coeur/direction';
import type { Commandes } from '../conduite/vehicule';

const el = (id: string) => document.getElementById(id)!;
/** Boutons, dans l'ordre standard des navigateurs. */
const B = { bas: 0, droite: 1, gauche: 2, haut: 3, l1: 4, r1: 5, l2: 6, r2: 7, start: 9, croixHaut: 12, croixBas: 13, croixGauche: 14, croixDroite: 15 } as const;
const NOMS = {
  xbox: { bas: 'A', droite: 'B', gauche: 'X', haut: 'Y', l1: 'LB', r1: 'RB', r2: 'RT', l2: 'LT', start: 'Menu' },
  playstation: { bas: 'Croix', droite: 'Rond', gauche: 'Carré', haut: 'Triangle', l1: 'L1', r1: 'R1', r2: 'R2', l2: 'L2', start: 'Options' },
  nintendo: { bas: 'B', droite: 'A', gauche: 'Y', haut: 'X', l1: 'L', r1: 'R', r2: 'ZR', l2: 'ZL', start: '+' },
} as const;
export type Famille = keyof typeof NOMS;
export type Vibrations = keyof typeof CONFIG.manette.vibrations;
type Moteur = { playEffect?: (t: string, o: { duration: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown>; reset?: () => Promise<unknown> };

/** Xbox et compatibles par défaut : c'est la disposition des manettes inconnues. */
export const famille = (id: string): Famille => (/playstation|dualshock|dualsense|sony|054c|^wireless controller/i.test(id) ? 'playstation' : /nintendo|057e|pro controller|joy-con/i.test(id) ? 'nintendo' : 'xbox');

/** Ce que la manette fait dans l'écran affiché. */
export interface EcranManette {
  /** Zone où se déplace le choix, ou `null` pendant la conduite et les scènes. */
  menu: HTMLElement | null;
  /** Élément choisi d'abord. */
  premier?: string;
  retour?: () => void;
  /** Gâchettes hautes : voisin précédent (-1) ou suivant (1). */
  voisin?: (sens: number) => void;
  /** Stick droit : tourner autour de la voiture. */
  tourner?: (dx: number, dy: number) => void;
}

/**
 * Manette Xbox, PlayStation et compatibles. Lue une fois par image ; elle prend la main dès qu'on s'en sert,
 * et la rend dès qu'on touche l'écran, la souris ou le clavier.
 */
export class Manette {
  sensibilite: Sensibilite = 'normale';
  vibrations: Vibrations = 'fortes';
  voiture = () => ({ vitesse: 0, drift: 0 });
  ecran = (): EcranManette => ({ menu: null });
  onPause = () => {};
  onReplacer = () => {};
  /** Bouton du bas, hors des menus : passe une scène. */
  onValider = () => {};
  onPrendre = () => {};
  onDebranchee = () => {};
  private pad: Gamepad | null = null;
  private cle = '';
  private avant: boolean[] = [];
  /** Boutons qui viennent de servir dans un menu : sans effet sur la voiture tant qu'on ne les a pas lâchés. */
  private readonly retenus = new Set<number>();
  private sens = '';
  private repetition = 0;
  private menuAvant: HTMLElement | null = null;
  private instant = 0;
  private finSecousse = 0;
  private prochaine = 0;
  private nitroAvant = false;
  private delaiAvis = 0;

  constructor() {
    try {
      const r = JSON.parse(localStorage.getItem(CONFIG.manette.cle) ?? '{}') as { sensibilite?: string; vibrations?: string };
      if (r.sensibilite && Object.hasOwn(CONFIG.manette.sensibilites, r.sensibilite)) this.sensibilite = r.sensibilite as Sensibilite;
      if (r.vibrations && Object.hasOwn(CONFIG.manette.vibrations, r.vibrations)) this.vibrations = r.vibrations as Vibrations;
    } catch { /* stockage refusé ou abîmé */ }
    for (const t of ['keydown', 'pointerdown'] as const) addEventListener(t, (e) => { if (e.isTrusted) this.rendre(); }, true);
    el('reglages-manette').addEventListener('click', (e) => {
      const d = (e.target as HTMLElement).closest('button')?.dataset;
      if (d?.stick) this.sensibilite = d.stick as Sensibilite;
      if (d?.vibrations) { this.vibrations = d.vibrations as Vibrations; this.secouer(200, .7, .7); }
      try { localStorage.setItem(CONFIG.manette.cle, JSON.stringify({ sensibilite: this.sensibilite, vibrations: this.vibrations })); } catch { /* stockage refusé */ }
      this.montrer();
    });
    this.montrer();
  }

  /** Vrai quand la manette est le dernier appareil utilisé. */
  get active() { return document.body.classList.contains('manette'); }

  private montrer() {
    for (const b of document.querySelectorAll<HTMLElement>('#reglages-manette button')) b.setAttribute('aria-pressed', String(b.dataset.stick === this.sensibilite || b.dataset.vibrations === this.vibrations));
  }
  private nommer(f: Famille) { for (const k of document.querySelectorAll<HTMLElement>('[data-bouton]')) k.textContent = NOMS[f][k.dataset.bouton as keyof typeof NOMS.xbox]; }

  avertir(texte: string) {
    const a = el('avis-manette');
    a.textContent = texte;
    a.hidden = false;
    clearTimeout(this.delaiAvis);
    this.delaiAvis = window.setTimeout(() => { a.hidden = true; }, 3500);
  }

  private prendre() {
    if (this.active) return;
    document.body.classList.add('manette');
    this.onPrendre();
  }
  private rendre() { if (this.active) { document.body.classList.remove('manette'); this.arreterVibrations(); } }

  /** Première manette reconnue, sinon la première branchée. */
  private trouver(): Gamepad | null {
    const l = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g?.connected && g.buttons.length >= 10 && g.axes.length >= 2);
    return l.find((g) => g.index === this.pad?.index) ?? l.find((g) => g.mapping === 'standard') ?? l[0] ?? null;
  }

  private valeur(i: number) { const b = this.pad?.buttons[i]; return b ? b.value || (b.pressed ? 1 : 0) : 0; }
  private tenu(i: number) { return this.valeur(i) > .3 && !this.retenus.has(i); }

  /** Une fois par image, même en pause. Vrai si l'on vient de s'en servir. */
  suivre(t: number): boolean {
    const dt = Math.min((t - this.instant) / 1000, .1), pad = this.trouver();
    this.instant = t;
    const cle = pad ? `${pad.index} ${pad.id}` : '';
    if (cle !== this.cle) {
      const etait = this.active, avait = !!this.cle;
      this.cle = cle;
      this.pad = pad;
      this.avant = pad ? pad.buttons.map((b) => b.pressed) : [];
      document.body.classList.toggle('manette-branchee', !!pad);
      if (pad) { this.nommer(famille(pad.id)); this.avertir('Manette connectée'); if (etait) this.prendre(); } else if (avait) { this.avertir('Manette débranchée'); this.rendre(); if (etait) this.onDebranchee(); }
      return !!pad;
    }
    this.pad = pad;
    if (!pad || !document.hasFocus()) return false;
    const presse = pad.buttons.map((_, i) => this.valeur(i) > .3), neufs = presse.map((p, i) => p && !this.avant[i]);
    this.avant = presse;
    presse.forEach((p, i) => { if (!p) this.retenus.delete(i); });
    if (neufs.includes(true) || Math.hypot(pad.axes[0], pad.axes[1]) > .5) this.prendre();
    if (!this.active) return false;

    const e = this.ecran();
    if (e.menu) this.naviguer(e, neufs, t);
    else {
      this.menuAvant = null;
      if (neufs[B.bas]) this.onValider();
      if (neufs[B.haut]) this.onReplacer();
    }
    if (neufs[B.start]) { this.retenus.add(B.start); this.onPause(); }
    const [x = 0, y = 0] = pad.axes.slice(2, 4).map((a) => zoneNeutre(a, CONFIG.manette.zoneMorte));
    if (e.tourner && (x || y)) e.tourner(x * dt * CONFIG.manette.tourner, y * dt * CONFIG.manette.tourner);
    return presse.includes(true) || pad.axes.slice(0, 4).some((a) => Math.abs(a) > .3);
  }

  private naviguer(e: EcranManette, neufs: boolean[], t: number) {
    const menu = e.menu!, pad = this.pad!, actuel = document.activeElement as HTMLElement | null;
    const premier = () => (e.premier && visible(el(e.premier)) ? el(e.premier) : choisissables(menu)[0])?.focus();
    if (menu !== this.menuAvant || !actuel || !menu.contains(actuel) || !visible(actuel)) { this.menuAvant = menu; premier(); this.sens = ''; }
    // Tout ce qui sert dans un menu reste sans effet sur la conduite jusqu'au relâchement
    neufs.forEach((n, i) => { if (n) this.retenus.add(i); });
    if (neufs[B.bas]) { (document.activeElement as HTMLElement | null)?.click(); return; }
    if (neufs[B.droite] && e.retour) { e.retour(); return; }
    if (e.voisin && (neufs[B.l1] || neufs[B.r1])) { e.voisin(neufs[B.r1] ? 1 : -1); return; }

    const [x, y] = pad.axes, croix = (i: number) => this.valeur(i) > .3;
    const sens = croix(B.croixGauche) ? 'gauche' : croix(B.croixDroite) ? 'droite' : croix(B.croixHaut) ? 'haut' : croix(B.croixBas) ? 'bas'
      : Math.hypot(x, y) < .55 ? '' : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'gauche' : 'droite') : y < 0 ? 'haut' : 'bas';
    if (sens !== this.sens) { this.sens = sens; this.repetition = t + CONFIG.manette.repetition[0]; } else if (t < this.repetition) return; else this.repetition = t + CONFIG.manette.repetition[1];
    if (!sens) return;
    const ici = document.activeElement as HTMLElement;
    if (ici instanceof HTMLInputElement && ici.type === 'range' && (sens === 'gauche' || sens === 'droite')) {
      if (sens === 'droite') ici.stepUp(); else ici.stepDown();
      ici.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const vers = voisinDe(ici, choisissables(menu), sens as Sens);
    if (vers) { vers.focus(); vers.scrollIntoView({ block: 'nearest' }); return; }
    // Plus rien à choisir de ce côté : on fait défiler
    if (sens === 'haut' || sens === 'bas') [menu, ...menu.querySelectorAll('*')].find((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY))?.scrollBy({ top: sens === 'bas' ? 90 : -90 });
  }

  lire(): Commandes {
    const C = CONFIG.manette, v = this.voiture(), croix = (this.tenu(B.croixGauche) ? 1 : 0) - (this.tenu(B.croixDroite) ? 1 : 0), drift = this.tenu(B.bas);
    const gachette = (i: number) => (this.retenus.has(i) ? 0 : zoneNeutre(this.valeur(i), C.zoneGachette));
    return {
      direction: croix || doser(this.pad?.axes[0] ?? 0, v.vitesse, v.drift !== 0 || drift, C.sensibilites[this.sensibilite]),
      gaz: gachette(B.r2), frein: gachette(B.l2), drift, nitro: this.tenu(B.gauche) || this.tenu(B.r1),
    };
  }

  /** Fait vibrer la manette, si elle et le navigateur le permettent. */
  secouer(ms: number, fort: number, faible: number) {
    const k = CONFORT.calme || !this.active ? 0 : CONFIG.manette.vibrations[this.vibrations], m = (this.pad as unknown as { vibrationActuator?: Moteur } | null)?.vibrationActuator;
    if (!k || !m?.playEffect) return;
    this.finSecousse = performance.now() + ms;
    void m.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, fort * k), weakMagnitude: Math.min(1, faible * k) }).catch(() => { /* effet refusé */ });
  }
  /** En course, à chaque image : grondement du drift et de la nitro, entre deux secousses. */
  ronronner(t: number, v: { drift: number; glisse: number; nitroActive: boolean }) {
    if (v.nitroActive && !this.nitroAvant) this.secouer(220, .7, .5);
    this.nitroAvant = v.nitroActive;
    if (t < this.prochaine || performance.now() < this.finSecousse - 40 || !(v.drift || v.nitroActive)) return;
    this.prochaine = t + 90;
    this.secouer(130, v.nitroActive ? .16 : 0, v.drift ? .12 + Math.min(.25, Math.abs(v.glisse) * .35) : .12);
  }
  arreterVibrations() { this.nitroAvant = false; void (this.pad as unknown as { vibrationActuator?: Moteur } | null)?.vibrationActuator?.reset?.().catch(() => { /* rien à arrêter */ }); }
}

export type Sens = 'gauche' | 'droite' | 'haut' | 'bas';
const visible = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const choisissables = (zone: HTMLElement) => [...zone.querySelectorAll<HTMLElement>('button, input:not([type=text]), summary')].filter((e) => !(e as HTMLButtonElement).disabled && visible(e));

/** Élément le plus proche dans une direction ; un écart de travers compte davantage qu'un écart droit devant. */
export function voisinDe<T extends { getBoundingClientRect(): { left: number; right: number; top: number; bottom: number } }>(ici: T, liste: T[], sens: Sens): T | null {
  const a = ici.getBoundingClientRect(), horizontal = sens === 'gauche' || sens === 'droite', s = sens === 'droite' || sens === 'bas' ? 1 : -1;
  let mieux: T | null = null, d = Infinity;
  for (const e of liste) {
    if (e === ici) continue;
    const b = e.getBoundingClientRect();
    const centre = horizontal ? (b.left + b.right - a.left - a.right) / 2 * s : (b.top + b.bottom - a.top - a.bottom) / 2 * s;
    if (centre < 4) continue;
    const droit = Math.max(0, horizontal ? (s > 0 ? b.left - a.right : a.left - b.right) : (s > 0 ? b.top - a.bottom : a.top - b.bottom));
    const travers = Math.max(0, horizontal ? Math.max(b.top - a.bottom, a.top - b.bottom) : Math.max(b.left - a.right, a.left - b.right));
    const decalage = Math.abs(horizontal ? b.top + b.bottom - a.top - a.bottom : b.left + b.right - a.left - a.right) / 2;
    // À gauche ou à droite, on reste sur la même ligne
    if (horizontal && travers > 0) continue;
    const n = droit + travers * 2.5 + decalage * .15;
    if (n < d) { d = n; mieux = e; }
  }
  return mieux;
}
