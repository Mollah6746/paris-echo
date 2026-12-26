import { CONFIG } from '../config';
import { angle, borner } from '../coeur/maths';
import type { Piste } from '../monde/piste';
import type { Course } from '../course/course';
import type { Commandes, Vehicule } from './vehicule';

/** Pilote automatique : sert aux tests et aux captures (?auto dans l'adresse). */
export function piloter(v: Vehicule, piste: Piste, ecart = 0): Commandes {
  const visee = 9 + v.vitesse * 0.42;
  const cible = piste.point(v.repere.distance + visee, ecart);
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

/** Démonstration : prend l'aspiration derrière l'écho le plus proche, puis le frôle. */
export function viser(course: Course, v: Vehicule): number {
  let cible = [-2, 2.5, -1, 3, 0][course.tour - 1] ?? 0, d = 60;
  for (const e of course.echos) {
    if (!e.solide || e.distance < -3 || e.distance > d) continue;
    d = e.distance;
    const ecart = e.pose.ecart;
    // De loin on suit sa trace ; de près on passe du côté où il reste de la place.
    cible = d > 17 ? ecart : ecart + (Math.abs(v.repere.ecart - ecart) > .6 ? Math.sign(v.repere.ecart - ecart) : ecart > 0 ? -1 : 1) * 3;
  }
  return Math.max(-5.8, Math.min(5.8, cible));
}

/** Pilote de démonstration complet : il garde sa nitro pour remonter sur un écho. */
export class PiloteDemo {
  private ecart = 0;
  /** Reste derrière le peloton au lieu de doubler : garde tous les échos à l'écran (mesures et captures). */
  prudent = false;
  constructor(private readonly piste: Piste, private readonly course: Course) {}
  piloter(v: Vehicule): Commandes {
    this.ecart += (viser(this.course, v) - this.ecart) * .025;
    const c = piloter(v, this.piste, this.ecart);
    if (this.prudent) {
      const d = Math.min(99, ...this.course.echos.filter((e) => e.distance > -4).map((e) => e.distance));
      if (d < 13) { c.gaz = 0; c.nitro = false; if (d < 7) c.frein = .5; }
      return c;
    }
    const chasse = this.course.echos.some((e) => e.solide && e.distance > 6 && e.distance < 70);
    if (chasse && !c.frein && !v.drift && !c.drift && (v.nitroActive || v.nitro > .45)) c.nitro = true;
    return c;
  }
}
