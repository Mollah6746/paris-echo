import { Color, Group, Vector3 } from 'three';
import { borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import type { Echo } from '../course/echo';
import type { Pose } from '../course/trace';
import { SOL } from '../monde/commun';
import type { Voiture } from '../voiture/voiture';
import { humidite } from '../rendu/textures';
import { Fumee, Traces, Traits } from './particules';

/** Relie la conduite aux effets : fumée, traces et étincelles. */
export class Effets {
  readonly groupe = new Group();
  private readonly fumee: Fumee;
  private readonly etincelles = new Traits('vec3(5., 3.4, 1.7)', 'vec3(3., .7, .1)', .020, .022, 14, 2.3);
  private readonly gouttes = new Traits('vec3(.62, .70, .92)', 'vec3(.16, .20, .34)', .013, .011, 11, 2.2);
  private readonly embruns: Fumee;
  private resteGouttes = 0;
  private resteEmbruns = 0;
  private readonly traces: Traces;
  private readonly p = new Vector3();
  private readonly couleur = new Color();
  private resteEchos = 0;
  private reste = 0;
  private resteEtincelles = 0;

  constructor(neon: number) {
    this.fumee = new Fumee(neon);
    this.traces = new Traces(neon);
    this.embruns = new Fumee(neon, true);
    this.groupe.add(this.embruns.maillage, this.gouttes.maillage);
    this.groupe.add(this.fumee.maillage, this.etincelles.maillage, this.traces.maillage);
  }

  set neon(c: number) { for (const x of [this.fumee, this.embruns, this.traces]) x.neon.setHex(c); }

  /** Fumée colorée des échos en drift. */
  echos(echos: readonly Echo[], poses: readonly Pose[], dt: number) {
    this.resteEchos += dt * 34;
    const n = Math.floor(this.resteEchos);
    this.resteEchos -= n;
    echos.forEach((e, i) => {
      const p = poses[i], travers = borner((Math.abs(p.glisse) - .13) / .5, 0, 1);
      if (travers < .05 || p.vitesse < 10 || e.devant < -30 || e.devant > 130) return;
      this.couleur.setHex(e.couleur);
      const sin = Math.sin(p.trajectoire + p.glisse), cos = Math.cos(p.trajectoire + p.glisse);
      const vx = Math.sin(p.trajectoire) * p.vitesse, vz = Math.cos(p.trajectoire) * p.vitesse;
      for (let k = 0; k < n; k++) {
        const s = Math.random() < .5 ? .8 : -.8, t = Math.random() * dt;
        this.p.set(p.x + cos * s - sin * 1.34 - vx * t, 0, p.z - sin * s - cos * 1.34 - vz * t);
        this.p.y = SOL.hauteur(this.p.x, this.p.z);
        this.fumee.emettre(this.p, vx * .2, vz * .2, .22 + .32 * travers, this.couleur);
      }
    });
  }

  /** Choc avec un écho : gerbe d'étincelles et bouffée de sa couleur au point de contact. */
  heurt(v: Vehicule, e: Echo) {
    const x = (v.x + e.pose.x) / 2, z = (v.z + e.pose.z) / 2;
    const vx = Math.sin(v.trajectoire) * v.vitesse, vz = Math.cos(v.trajectoire) * v.vitesse, y = SOL.hauteur(x, z);
    this.couleur.setHex(e.couleur);
    for (let i = 0; i < 60; i++) this.etincelles.emettre(this.p.set(x, y + .3 + Math.random() * .5, z), vx * .8, 2.6, vz * .8, 13);
    for (let i = 0; i < 9; i++) this.fumee.emettre(this.p.set(x, y, z), vx * .7, vz * .7, .55, this.couleur);
  }

  /** Contact glissant : quelques étincelles le long du flanc. */
  frotter(v: Vehicule, e: Echo) {
    const x = (v.x + e.pose.x) / 2, z = (v.z + e.pose.z) / 2, vx = Math.sin(v.trajectoire) * v.vitesse, vz = Math.cos(v.trajectoire) * v.vitesse;
    for (let i = 0; i < 16; i++) this.etincelles.emettre(this.p.set(x, SOL.hauteur(x, z) + .3 + Math.random() * .4, z), vx * .8, 1.6, vz * .8, 6);
  }

  /** Série de frôlements : gerbe de plus en plus fournie autour de la voiture, à partir du deuxième. */
  serie(v: Vehicule, voiture: Voiture, couleur: number, rang: number) {
    const vx = Math.sin(v.trajectoire) * v.vitesse, vz = Math.cos(v.trajectoire) * v.vitesse;
    this.couleur.setHex(couleur);
    for (let i = 0; i < (rang - 1) * 34; i++) {
      this.p.set((i % 2 ? 1 : -1) * (.9 + Math.random() * .3), .2 + Math.random() * .5, -2 + Math.random() * 3.4);
      voiture.groupe.localToWorld(this.p);
      this.etincelles.emettre(this.p, vx * .86, 2 + rang, vz * .86, 4 + rang * 2.2);
    }
    for (let i = 0; i < (rang - 1) * 5; i++) this.fumee.emettre(voiture.positionRoue(true, i % 2 ? 1 : -1, this.p), vx * .75, vz * .75, .28 + .08 * rang, this.couleur);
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
    // Eau soulevée par les roues : un voile permanent, une gerbe dans les flaques
    if (v.vitesse > 9) {
      const f = borner(v.vitesse / 60, 0, 1.2);
      voiture.positionRoue(true, 1, p);
      const flaque = Math.max(0, humidite(p.x, p.z) - .47) * 7;
      this.resteEmbruns += dt * 46 * f;
      this.resteGouttes += dt * (70 * f + 260 * f * Math.min(flaque, 1));
      const cos = Math.cos(voiture.groupe.rotation.y), sin = Math.sin(voiture.groupe.rotation.y);
      while (this.resteEmbruns > 1) {
        this.resteEmbruns--;
        const s = Math.random() < .5 ? 1 : -1, t = Math.random() * dt;
        voiture.positionRoue(true, s, p);
        p.x -= vx * t; p.z -= vz * t;
        this.embruns.emettre(p, vx * .42 + cos * s * 1.2, vz * .42 - sin * s * 1.2, .10 + .16 * f);
      }
      while (this.resteGouttes > 1) {
        this.resteGouttes--;
        const s = Math.random() < .5 ? 1 : -1, t = Math.random() * dt, large = 1.4 + 4.5 * Math.min(flaque, 1) * Math.random();
        voiture.positionRoue(Math.random() < .7, s, p);
        p.x -= vx * t; p.z -= vz * t; p.y += .03 + Math.random() * .2;
        this.gouttes.emettre(p, vx * .5 + cos * s * large, 1.3 + Math.random() * 2.2 * (1 + flaque * .5), vz * .5 - sin * s * large, 2);
      }
    }
    this.embruns.mettreAJour(dt);
    this.gouttes.mettreAJour(dt);
    this.fumee.mettreAJour(dt);
    this.etincelles.mettreAJour(dt);
  }
}
