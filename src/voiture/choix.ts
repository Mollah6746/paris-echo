import { CONFIG, type CleVoiture } from '../config';
import type { Tenue } from './voiture';

export const CLES = Object.keys(CONFIG.voitures) as CleVoiture[];

/** Voiture choisie et tenue de chacune, gardées dans ce navigateur. */
export class Choix {
  private choisie: CleVoiture = CONFIG.voitureDepart;
  /** Voiture imposée par une épreuve ; le choix du garage reste intact. */
  imposee: CleVoiture | null = null;
  readonly tenues = Object.fromEntries(CLES.map((c) => [c, { ...CONFIG.voitures[c].tenue }])) as Record<CleVoiture, Tenue>;

  /** `options` : l'adresse peut imposer ?voiture=, ?peinture=, ?finition= et ?neon=. */
  constructor(private readonly garder: boolean, options = new URLSearchParams()) {
    if (garder) try {
      const d = JSON.parse(localStorage.getItem(CONFIG.cleGarage) ?? 'null');
      this.prendre(d?.voiture);
      for (const c of CLES) this.habiller(c, d?.tenues?.[c] ?? {});
    } catch { /* stockage absent ou illisible : choix de départ */ }
    this.prendre(options.get('voiture'));
    this.habiller(this.voiture, { peinture: options.get('peinture'), finition: options.get('finition'), neon: options.get('neon') });
  }

  get voiture() { return this.imposee ?? this.choisie; }
  get tenue() { return this.tenues[this.voiture]; }
  get profil() { return CONFIG.voitures[this.voiture].profil; }

  prendre(c: unknown) { if (typeof c === 'string' && Object.hasOwn(CONFIG.voitures, c)) this.choisie = c as CleVoiture; }
  /** N'accepte que des clés connues. */
  habiller(c: CleVoiture, t: { [K in keyof Tenue]?: unknown }) {
    const tables = { peinture: CONFIG.peintures, finition: CONFIG.finitions, neon: CONFIG.neons };
    for (const k of ['peinture', 'finition', 'neon'] as const) {
      const v = t[k];
      if (typeof v === 'string' && Object.hasOwn(tables[k], v)) Object.assign(this.tenues[c], { [k]: v });
    }
  }

  ecrire() {
    if (!this.garder) return;
    try { localStorage.setItem(CONFIG.cleGarage, JSON.stringify({ voiture: this.choisie, tenues: this.tenues })); } catch { /* stockage refusé */ }
  }
}
