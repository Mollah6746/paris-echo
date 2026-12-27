import { CONFIG, type CleVoiture } from '../config';
import { hasard } from '../coeur/maths';
import { CIRCUITS, type DefinitionPiste } from '../monde/piste';
import type { Course } from './course';
import type { Releve } from './releve';

export type Genre = keyof typeof CONFIG.defi.objectifs;
/** Le même pour tout le monde ce jour-là : circuit, voiture imposée, objectif et ses trois paliers (bronze, argent, or). */
export interface Defi { jour: string; circuit: DefinitionPiste; voiture: CleVoiture; genre: Genre; paliers: readonly number[] }

const GENRES = Object.keys(CONFIG.defi.objectifs) as Genre[], VOITURES = Object.keys(CONFIG.voitures) as CleVoiture[];
export const RANGS = ['', 'bronze', 'argent', 'or'] as const;

/** « 2026-12-27 », à l'heure locale. */
export const cleJour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const numero = (jour: string) => Math.round(Date.parse(`${jour}T00:00:00Z`) / 864e5);
const jourDe = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);

/** Tirage sans répétition : chaque élément sort une fois par cycle, dans un ordre qui change à chaque cycle. */
function tirer<T>(liste: readonly T[], n: number, graine: number): T {
  const L = liste.length, melange = (cycle: number) => {
    const r = hasard(graine + cycle * 7919), l = [...liste];
    for (let i = 0; i < 5; i++) r();
    for (let i = L - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    return l;
  };
  const cycle = Math.floor(n / L), l = melange(cycle);
  // Deux jours de suite ne se ressemblent jamais, même d'un cycle à l'autre
  if (l[0] === melange(cycle - 1)[L - 1]) [l[0], l[1]] = [l[1], l[0]];
  return l[n % L];
}

export function defiDuJour(jour = cleJour()): Defi {
  const n = numero(jour), circuit = tirer(CIRCUITS.filter((c) => !c.defiDepuis || jour >= c.defiDepuis), n, 11), genre = tirer(GENRES, n, 23);
  const { anciens } = CONFIG.defi;
  const paliers = (genre === 'frolements' && jour <= anciens.dernierJour ? anciens.frolements : CONFIG.defi.objectifs[genre].paliers) as Record<string, readonly number[]> | readonly number[];
  return { jour, circuit, voiture: tirer(VOITURES, n, 37), genre, paliers: Array.isArray(paliers) ? paliers : (paliers as Record<string, readonly number[]>)[circuit.cle] };
}

/** Les temps se battent vers le bas, le reste vers le haut. */
export const chronometre = (g: Genre) => g === 'temps' || g === 'tour';

/** Valeur atteinte ; `null` tant qu'elle n'existe pas (aucun tour bouclé, course non terminée). */
export function valeur(d: Defi, c: Course, r: Releve): number | null {
  if (d.genre === 'temps') return c.phase === 'fin' ? c.total : null;
  if (d.genre === 'tour') return c.tours.length ? Math.min(...c.tours) : null;
  return d.genre === 'frolements' ? c.frolements : d.genre === 'serie' ? c.meilleureSerie : r.drift;
}

/** 0 : rien, puis bronze, argent, or. */
export function rang(d: Defi, v: number | null) {
  if (v === null) return 0;
  return d.paliers.filter((p) => (chronometre(d.genre) ? v <= p : v >= p)).length;
}

interface Resultat { valeur: number; rang: number }
/** Meilleur résultat de chaque jour. */
export class Defis {
  private readonly jours: Record<string, Resultat> = {};
  constructor(private readonly garder = true) {
    if (garder) try {
      const d = JSON.parse(localStorage.getItem(CONFIG.defi.cle) ?? '{}');
      for (const [j, r] of Object.entries(d as Record<string, Resultat>)) if (/^\d{4}-\d\d-\d\d$/.test(j) && Number.isFinite(r?.valeur) && [0, 1, 2, 3].includes(r.rang)) this.jours[j] = { valeur: r.valeur, rang: r.rang };
    } catch { /* stockage absent ou illisible */ }
  }
  lire(jour: string): Resultat | null { return Object.hasOwn(this.jours, jour) ? this.jours[jour] : null; }

  /** Rend vrai si le résultat du jour s'améliore. */
  proposer(d: Defi, v: number) {
    const a = this.lire(d.jour);
    if (a && (chronometre(d.genre) ? v >= a.valeur : v <= a.valeur)) return false;
    this.jours[d.jour] = { valeur: v, rang: rang(d, v) };
    const anciens = Object.keys(this.jours).sort().slice(0, -CONFIG.defi.joursGardes);
    for (const j of anciens) delete this.jours[j];
    if (this.garder) try { localStorage.setItem(CONFIG.defi.cle, JSON.stringify(this.jours)); } catch { /* stockage refusé */ }
    return true;
  }

  /** Jours d'affilée avec au moins le bronze. Celui d'aujourd'hui, s'il reste à faire, n'interrompt rien. */
  suite(jour = cleJour()) {
    let n = numero(jour), s = 0;
    if (!this.lire(jour)?.rang) n--;
    while (this.lire(jourDe(n))?.rang) { s++; n--; }
    return s;
  }
}
