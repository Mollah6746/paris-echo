import { CONFIG } from '../config';
import { angle, borner } from '../coeur/maths';
import type { Piste } from '../monde/piste';
import type { Commandes, Vehicule } from './vehicule';

/** Pilote automatique : sert aux tests et aux captures (?auto dans l'adresse). */
export function piloter(v: Vehicule, piste: Piste): Commandes {
  const visee = 9 + v.vitesse * 0.42;
  const cible = piste.point(v.repere.distance + visee, 0);
  const erreur = angle(Math.atan2(cible.x - v.x, cible.z - v.z) - v.trajectoire);
  const rotation = (2 * v.vitesse * Math.sin(erreur)) / visee;

  let courbe = 0;
  for (let d = 0; d < v.vitesse * 1.3; d += 3) {
    const i = Math.floor((v.repere.distance + d) / piste.pas) % piste.n;
    if (Math.abs(piste.courbure[i]) > Math.abs(courbe)) courbe = piste.courbure[i];
  }
  const D = CONFIG.conduite.drift;
  const vitesseSure = Math.sqrt((D.accelLaterale * 0.82) / Math.max(Math.abs(courbe), 1e-4));
  const ici = piste.courbure[Math.floor((v.repere.distance + v.vitesse * 0.35) / piste.pas) % piste.n];
  const frein = v.vitesse > vitesseSure * 1.12 ? 1 : 0;

  if (v.drift) {
    const max = (D.accelLaterale + D.appui * v.vitesse) / Math.max(v.vitesse, 1);
    const part = (rotation * v.drift) / max;
    const s = part > D.partNeutre
      ? (part - D.partNeutre) / (D.partBraque - D.partNeutre)
      : (part - D.partNeutre) / (D.partNeutre - D.partContre);
    const continuer = Math.abs(ici) > 1 / 130 && Math.sign(ici) === v.drift;
    return { direction: borner(s, -1, 1) * v.drift, gaz: 1, frein: 0, drift: continuer, nitro: false };
  }
  const drift = Math.abs(ici) > 1 / 85 && v.vitesse > 18;
  return {
    direction: drift ? Math.sign(ici) : borner(erreur * 4, -1, 1),
    gaz: frein ? 0 : 1, frein, drift,
    nitro: Math.abs(courbe) < 1 / 260 && v.nitro > 0.15,
  };
}
