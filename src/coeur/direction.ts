import { CONFIG } from '../config';
import { borner } from './maths';

export type Sensibilite = keyof typeof CONFIG.tactile.sensibilites;

/**
 * Direction voulue (-1 à droite, 1 à gauche) pour un geste `k` : -1 à fond à gauche, 1 à fond à droite.
 * Plus on va vite, plus le centre s'adoucit ; en drift, tout répond plus fort. À fond, on braque toujours à fond.
 */
export function braquage(k: number, vitesse: number, drift: boolean, sensibilite: Sensibilite): number {
  const T = CONFIG.tactile, zone = T.zoneMorte;
  const a = borner((Math.abs(k) - zone) / (1 - zone) * T.sensibilites[sensibilite] * (drift ? T.forceDrift : 1), 0, 1);
  const rapide = borner(vitesse / CONFIG.conduite.vitesseMax, 0, 1);
  const s = a ** (drift ? T.douceurDrift : T.douceur + (T.douceurVitesse - T.douceur) * rapide);
  return s === 0 ? 0 : k > 0 ? -s : s;
}

/** Valeur d'un stick ou d'une gâchette, sans effet autour du centre. */
export const zoneNeutre = (x: number, zone: number) => Math.sign(x) * borner((Math.abs(x) - zone) / (1 - zone), 0, 1);

/** Direction du stick d'une manette (-1 à gauche, 1 à droite). À fond, on braque toujours à fond ; `douceur` règle le reste. */
export function doser(x: number, vitesse: number, drift: boolean, douceur: number): number {
  const M = CONFIG.manette, a = borner(Math.abs(zoneNeutre(x, M.zoneMorte)) / M.butee, 0, 1);
  const s = a ** (drift ? 1 : douceur * (1 + M.douceurVitesse * borner(vitesse / CONFIG.conduite.vitesseMax, 0, 1)));
  return s === 0 ? 0 : x > 0 ? -s : s;
}

/**
 * Inclinaison du téléphone tenu comme un volant, en degrés : positive vers la droite.
 * `beta`, `gamma` : capteur du navigateur ; `ecran` : rotation de l'affichage (90 ou 270 en paysage).
 */
export function inclinaison(beta: number, gamma: number, ecran: number): number {
  const r = Math.PI / 180, b = beta * r, g = gamma * r, e = ecran * r;
  // Direction du ciel, vue du téléphone, puis ramenée aux axes de l'image
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g);
  const droite = x * Math.cos(e) - y * Math.sin(e), haut = x * Math.sin(e) + y * Math.cos(e);
  // Téléphone presque à plat : la profondeur stabilise la mesure
  return -Math.atan2(droite, Math.hypot(haut, z * .5)) / r;
}
