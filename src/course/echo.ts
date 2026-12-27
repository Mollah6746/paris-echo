import { CONFIG } from '../config';
import { angle, borner, lisser } from '../coeur/maths';
import { poseVide, type Pose, type Trace } from './trace';

/**
 * Un tour passé qui revient. Il relit l'enregistrement en boucle : à chaque passage de la ligne,
 * le petit décalage entre la fin et le début du tour s'efface en douceur. Ce même décalage
 * fait naître l'écho exactement sur la voiture, puisque son tour finit là où elle se trouve.
 */
export class Echo {
  readonly couleur: number;
  age = 0;
  readonly pose = poseVide();
  /** Un écho non solide se traverse : ni choc, ni frôlement, ni aspiration. */
  solide = false;
  traversableJusqua: number;
  /** Position par rapport au joueur, dans l'axe du joueur (devant > 0, gauche > 0), et jeu entre les carrosseries. */
  devant = 0;
  gauche = 0;
  jeu = 99;
  /** Écart le long de la piste, positif devant : reste juste en virage. */
  distance = 0;
  /** Vitesse à laquelle il se rapproche. */
  approche = 0;
  dernierFrolement = -99;
  /** Temps passé flanc contre flanc ; il faut se dégager pour compter un nouveau frôlement. */
  tempsFlanc = 0;
  pretFrolement = true;
  /** Doublé pendant un contact léger : le frôlement compte dès qu'on s'est dégagé. */
  croiseTouche = false;
  /** Vrai quand le joueur est à la bonne distance pour un frôlement : la bordure s'illumine. */
  proche = false;
  /** Temps passé dans son sillage : assez long, il donne un élan au dépassement. */
  sillage = 0;
  /** Durée du contact glissant en cours. */
  tempsGlisse = 0;
  dernierGlissement = -99;
  private readonly dx: number;
  private readonly dz: number;
  private readonly dcap: number;

  /** `avance` : place prise devant le joueur, en secondes. */
  constructor(readonly numero: number, readonly trace: Trace, readonly duree: number, readonly avance: number) {
    this.couleur = CONFIG.echos.couleurs[(numero - 1) % CONFIG.echos.couleurs.length];
    this.traversableJusqua = CONFIG.echos.graceLigne;
    const fin = trace.lire(trace.etendue, poseVide()), debut = trace.lire(0, poseVide());
    this.dx = fin.x - debut.x;
    this.dz = fin.z - debut.z;
    this.dcap = angle(fin.trajectoire - debut.trajectoire);
    this.lire(0, this.pose);
  }

  /** Instant relu dans l'enregistrement : il file d'abord plus vite pour jaillir devant la voiture. */
  private instant(age: number) {
    const t = borner(age / (CONFIG.echos.dureeJaillissement + CONFIG.echos.jaillissementParAvance * this.avance), 0, 1);
    return age + this.avance * t * t * (3 - 2 * t);
  }

  /** Pose à un âge donné ; `recul` remonte le temps de l'enregistrement (sillage). */
  lire(age: number, p: Pose, recul = 0): Pose {
    const brut = Math.max(0, this.instant(age) - recul), t = brut % this.duree;
    this.trace.lire(t, p);
    const k = 1 - lisser(0, CONFIG.echos.raccord, t);
    if (k > 0) { p.x += this.dx * k; p.z += this.dz * k; p.trajectoire += this.dcap * k; }
    return p;
  }

  avancer(dt: number) {
    this.age += dt;
    this.lire(this.age, this.pose);
  }
}
