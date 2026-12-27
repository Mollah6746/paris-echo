import { CONFIG, type CleVoiture } from '../config';
import { CIRCUITS, type DefinitionPiste } from '../monde/piste';

/** Temps envoyé par quelqu'un : tours en secondes, dans l'ordre. */
export interface Partage { circuit: DefinitionPiste; voiture: CleVoiture; tours: number[]; nom: string }

const PREFIXE = '#temps=';
/** Le circuit des quais garde une clé d'origine peu pratique dans une adresse. */
const court = (d: DefinitionPiste) => (d.quai ? 'quais' : d.cle);
/** Nom lisible, court, sans caractère de contrôle ni d'écriture inversée. */
export const nettoyer = (nom: string) => [...nom.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()].slice(0, CONFIG.partage.nomMax).join('');

/** Le temps tient dans la partie de l'adresse qui suit le # : elle n'est jamais envoyée au serveur. */
export const versAncre = (p: Partage) => `${PREFIXE}${[court(p.circuit), p.voiture, p.tours.map((t) => Math.round(t * 1000).toString(36)).join('-'), encodeURIComponent(nettoyer(p.nom))].join('.')}`;

/** Rend `null` si l'adresse ne contient aucun temps, `'illisible'` s'il est abîmé. */
export function depuisAncre(ancre: string): Partage | null | 'illisible' {
  if (!ancre.startsWith(PREFIXE)) return null;
  const [c, v, t = '', ...reste] = ancre.slice(PREFIXE.length).split('.');
  const circuit = CIRCUITS.find((d) => court(d) === c), tours = t.split('-').map((x) => (/^[0-9a-z]{1,6}$/.test(x) ? parseInt(x, 36) / 1000 : 0));
  let nom = '';
  try { nom = nettoyer(decodeURIComponent(reste.join('.'))); } catch { /* nom abîmé : on s'en passe */ }
  if (!circuit || !v || !Object.hasOwn(CONFIG.voitures, v) || tours.length !== CONFIG.course.tours || tours.some((x) => x < 10 || x > 900)) return 'illisible';
  return { circuit, voiture: v as CleVoiture, tours, nom };
}
