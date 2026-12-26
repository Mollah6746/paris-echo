import { Group, Vector3 } from 'three';
import { borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import type { Voiture } from '../voiture/voiture';
import { Etincelles, Fumee, Traces } from './particules';

/** Relie la conduite aux effets : fumée, traces et étincelles. */
export class Effets {
  readonly groupe = new Group();
  private readonly fumee: Fumee;
  private readonly etincelles = new Etincelles();
  private readonly traces: Traces;
  private readonly p = new Vector3();
  private reste = 0;
  private resteEtincelles = 0;

  constructor(neon: number) {
    this.fumee = new Fumee(neon);
    this.traces = new Traces(neon);
    this.groupe.add(this.fumee.maillage, this.etincelles.maillage, this.traces.maillage);
  }

  /** `choc` et `coteMur` : maximum observé sur les pas de simulation de l'image. */
  mettreAJour(v: Vehicule, voiture: Voiture, dt: number, choc: number, coteMur: number) {
    const p = this.p;
    const travers = borner((Math.abs(v.glisse) - .13) / .5, 0, 1) * borner(v.vitesse / 18, 0, 1);
    const vx = Math.sin(v.trajectoire) * v.vitesse, vz = Math.cos(v.trajectoire) * v.vitesse;
    this.traces.mettreAJour(dt);

    const depart = v.vitesse > .5 && v.vitesse < 13 && v.accelLongitudinale > 15 ? .55 : 0;
    const intensite = Math.max(travers, depart);
    this.reste += intensite > .02 ? dt * (26 + 62 * intensite) : 0;
    while (this.reste > 1) {
      this.reste--;
      voiture.positionRoue(true, Math.random() < .5 ? 1 : -1, p);
      // Réparties sur le trajet de l'image, sinon la fumée part en paquets.
      const t = Math.random() * dt;
      p.x -= vx * t; p.z -= vz * t;
      this.fumee.emettre(p, vx * .20, vz * .20, .30 + .42 * intensite);
    }
    [[true, 1], [true, -1], [false, 1], [false, -1]].forEach(([arriere, cote], i) => {
      voiture.positionRoue(arriere as boolean, cote as number, p);
      this.traces.poser(i, p, arriere ? travers > .06 || depart > 0 : travers > .55);
    });

    // Fond plat qui frotte en plein drift
    this.resteEtincelles += travers > .75 && v.vitesse > 24 ? dt * 38 : 0;
    while (this.resteEtincelles > 1) {
      this.resteEtincelles--;
      p.set(-Math.sign(v.glisse) * .85, .08, -1.5 + Math.random() * .6);
      voiture.groupe.localToWorld(p);
      this.etincelles.emettre(p, vx * .55, 1.2, vz * .55, 5);
    }
    if (coteMur && v.vitesse > 5) {
      const n = Math.min(26, (choc > 1.5 ? 6 + choc * 1.6 : 0) + v.vitesse * dt * 1.6);
      for (let i = 0; i < n; i++) {
        p.set(coteMur * 1.0, .25 + Math.random() * .4, (Math.random() - .2) * 3);
        voiture.groupe.localToWorld(p);
        const ex = -Math.cos(v.repere.cap) * coteMur, ez = Math.sin(v.repere.cap) * coteMur;
        this.etincelles.emettre(p, vx * .6 + ex * 4, 2.2, vz * .6 + ez * 4, 7);
      }
    }
    this.fumee.mettreAJour(dt);
    this.etincelles.mettreAJour(dt);
  }
}
