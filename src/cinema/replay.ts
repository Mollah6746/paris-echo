import { angle, borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import type { Echo } from '../course/echo';
import type { DernierTour } from '../course/course';
import { poseVide } from '../course/trace';

/** Rejoue le dernier tour : la voiture depuis son enregistrement, et chaque écho là où il était. */
export class Replay {
  /** Instant dans le tour. */
  t = 0;
  private readonly p = poseVide();
  private vitesseAvant = 0;
  private trajectoireAvant = 0;

  constructor(private readonly tour: DernierTour, private readonly echos: readonly Echo[], private readonly v: Vehicule) {
    this.placer(1 / 60);
  }

  get duree() { return this.tour.trace.etendue; }

  /** Moment fort tout proche : il mérite un ralenti. */
  get moment() { return this.tour.moments.some((m) => this.t > m - .25 && this.t < m + .3); }
  /** Un moment fort arrive : la caméra doit déjà être bien placée. */
  get momentProche() { return this.tour.moments.some((m) => this.t > m - 2 && this.t < m + .3); }

  /** Rend vrai quand le tour recommence. */
  avancer(dt: number) {
    this.t += dt;
    const boucle = this.t >= this.duree;
    if (boucle) this.t = 0;
    this.placer(dt);
    return boucle;
  }

  private placer(dt: number) {
    const { v, t } = this, p = this.tour.trace.lire(t, this.p);
    v.x = p.x; v.z = p.z; v.trajectoire = p.trajectoire; v.glisse = p.glisse; v.vitesse = p.vitesse; v.direction = p.direction;
    v.drift = p.drift ? Math.sign(p.glisse) || 1 : 0;
    v.nitroActive = p.nitro;
    v.frein = p.frein ? 1 : 0;
    v.choc = v.coteMur = v.relance = v.aspiration = 0;
    v.repere = { ...v.repere, distance: p.distance, ecart: p.ecart, cap: p.trajectoire };
    if (dt > 0) {
      v.accelLongitudinale = borner((p.vitesse - this.vitesseAvant) / dt, -45, 45);
      v.accelLaterale = borner((angle(p.trajectoire - this.trajectoireAvant) / dt) * p.vitesse, -60, 60);
    }
    this.vitesseAvant = p.vitesse;
    this.trajectoireAvant = p.trajectoire;
    this.echos.forEach((e, i) => {
      e.age = this.tour.ages[i] + t;
      e.lire(e.age, e.pose);
      e.solide = e.age > 1.2;
      // Assez loin pour rester bien visibles : personne ne conduit pendant le replay.
      e.devant = e.gauche = 50;
    });
  }
}
