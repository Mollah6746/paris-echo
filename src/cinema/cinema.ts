import { Quaternion, Vector3, type Object3D, type PerspectiveCamera } from 'three';
import { CONFIG } from '../config';
import { CONFORT } from '../coeur/confort';
import { borner, lisser, melanger } from '../coeur/maths';
import type { Pose } from '../course/trace';
import { SOL } from '../monde/commun';
import type { Piste } from '../monde/piste';

type P3 = readonly [number, number, number];
/** Plan de cinéma dans le repère de la voiture : la caméra glisse d'un point à l'autre. */
interface Plan { duree: number; de: P3; a: P3; vise: P3; viseFin?: P3; champ: readonly [number, number] }

/** Introduction : arrière dans le noir, regard des phares, profil, puis on rejoint la conduite. */
const PLANS: readonly Plan[] = [
  { duree: 2.6, de: [-2.9, .42, -4.3], a: [-1.0, .62, -4.7], vise: [0, .62, -1.4], champ: [36, 32] },
  { duree: 2.7, de: [2.9, .55, 5.6], a: [1.5, .72, 4.8], vise: [.1, .55, 1.2], champ: [34, 30] },
  { duree: 2.3, de: [4.9, .9, 2.6], a: [4.2, 1.35, -3.4], vise: [0, .62, .5], viseFin: [0, .75, .4], champ: [42, 48] },
];
export const DUREE_INTRO = PLANS.reduce((s, p) => s + p.duree, 0);
/** Instant où les phares s'allument. */
export const INSTANT_PHARES = 3.3;
/** Néons et feux arrière, pendant le premier plan. */
export const INSTANT_NEONS = 1.1;
/** Allumage électrique : deux éclats, un éclair, puis la lumière stable. */
export function allumage(t: number) {
  if (t < 0) return 0;
  if (CONFORT.calme) return borner(t / .7, 0, 1);
  if (t < .30) return (t < .05 || (t > .13 && t < .19)) ? .55 : .06;
  return 1 + 1.1 * Math.exp(-(t - .30) * 5);
}

export class Cinema {
  private readonly p = new Vector3();
  private readonly v = new Vector3();
  private readonly ancienneP = new Vector3();
  private readonly ancienQ = new Quaternion();
  private ancienChamp = 50;
  /** Plan fixe du replay : position au bord de la piste. */
  private readonly poste = new Vector3();
  private planReplay = -1;
  private finPlan = 0;

  constructor(private readonly camera: PerspectiveCamera, public piste: Piste) {}

  private poser(auto: Object3D, position: P3, vise: P3, champ: number) {
    const c = this.camera;
    c.position.copy(auto.localToWorld(this.p.set(...position)));
    c.position.y = Math.max(c.position.y, SOL.hauteur(c.position.x, c.position.z) + .3);
    c.up.set(0, 1, 0);
    c.lookAt(auto.localToWorld(this.v.set(...vise)));
    this.cadrer(champ);
  }
  private cadrer(champ: number) {
    const c = this.camera, k = c.aspect < 1.2 ? 1 + (1.2 - c.aspect) * .6 : 1;
    c.fov = Math.min(champ * k, 100);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  /** Lent tour de la voiture, derrière le titre. */
  accueil(auto: Object3D, t: number) {
    // La voiture se tient en haut de l'image : le titre et les cartes occupent le bas.
    const lieu = this.piste.definition.accueil, p = auto.position;
    const a = lieu ? Math.PI + Math.atan2(lieu.vers[0] - p.x, lieu.vers[1] - p.z) - auto.rotation.y + .10 + Math.sin(t * .13) * .13 : 2.5 + Math.sin(t * .13) * .75, c = this.camera, couche = c.aspect > 1.2 && innerHeight <= 520, bas = couche ? .46 : c.aspect > 1.2 ? (lieu ? .20 : .24) : .1;
    this.poser(auto, [Math.sin(a) * 6.9, .66 + .1 * Math.sin(t * .21), Math.cos(a) * 6.9], [0, .78, 0], lieu ? 53 : 46);
    c.projectionMatrix.elements[9] -= bas;
    // Téléphone couché : le titre occupe la gauche, la voiture se montre au-dessus des cartes
    if (couche) c.projectionMatrix.elements[8] -= .47;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  intro(auto: Object3D, t: number) {
    let i = 0;
    while (i < PLANS.length - 1 && t > PLANS[i].duree) t -= PLANS[i++].duree;
    const p = PLANS[i], k = borner(t / p.duree, 0, 1), s = k * k * (3 - 2 * k) * .6 + k * .4;
    const mix = (a: P3, b: P3): P3 => [melanger(a[0], b[0], s), melanger(a[1], b[1], s), melanger(a[2], b[2], s)];
    this.poser(auto, mix(p.de, p.a), mix(p.vise, p.viseFin ?? p.vise), melanger(p.champ[0], p.champ[1], s));
  }

  /** Retient la vue actuelle, pour glisser ensuite vers la caméra de conduite. */
  retenir() { this.ancienneP.copy(this.camera.position); this.ancienQ.copy(this.camera.quaternion); this.ancienChamp = this.camera.fov; }
  /** À appeler après la caméra de conduite ; k va de 0 (ancienne vue) à 1. */
  fondre(k: number) {
    if (k >= 1) return;
    const c = this.camera, s = 1 - (1 - k) ** 3, champ = melanger(this.ancienChamp, c.fov, s);
    c.position.lerpVectors(this.ancienneP, c.position, s);
    c.quaternion.slerpQuaternions(this.ancienQ, c.quaternion, s);
    this.cadrer(champ);
  }

  /** Arrivée : la caméra dépasse la voiture au ralenti et se retourne vers elle. */
  arrivee(auto: Object3D, t: number) {
    const k = lisser(0, CONFIG.cinema.arrivee, t);
    // Face à la tour, elle descend au ras de la route et laisse la voiture filer sous le feu d'artifice
    if (this.piste.definition.tour) { this.poser(auto, [melanger(0, 3.6, k), melanger(1.75, .55, k), melanger(-6.4, -8.6, k)], [melanger(0, -2.2, k), melanger(1.2, 6, k), 12], melanger(62, 64, k)); return; }
    const a = Math.PI + 2.45 * k, r = melanger(6.4, 5.2, Math.sin(k * Math.PI));
    this.poser(auto, [Math.sin(a) * -r, melanger(1.75, .62, k), Math.cos(a) * r], [0, .7, melanger(2.5, .2, k)], melanger(62, 44, k));
  }

  debutReplay() { this.planReplay = -1; this.finPlan = 0; }

  /** Enchaîne les plans du replay ; rend vrai quand la caméra regarde la route en roulant avec la voiture. */
  replay(auto: Object3D, distance: number, vitesse: number, t: number, moment: boolean, echos: readonly Pose[]): boolean {
    this.cadrerEchos(auto, echos);
    const c = this.camera, d = c.position.distanceTo(auto.position);
    const depasse = this.fixe && d > 46 && this.v.subVectors(auto.position, c.position).dot(auto.getWorldDirection(this.p)) > 0;
    if (t >= this.finPlan || depasse) { this.changerPlan(distance, vitesse, t, moment); this.cadrerEchos(auto, echos); }
    const s = t - (this.finPlan - CONFIG.cinema.plan), k = borner(s / CONFIG.cinema.plan, 0, 1);
    const d1 = this.devant, cote = this.cote;
    switch (this.planReplay % 6) {
      case 3:
        // De trois quarts, au ras de la route, du côté opposé à l'écho visé : les deux voitures tiennent dans l'image
        this.poser(auto, [-cote * melanger(2.5, 1.7, k), melanger(.7, 1.15, k), -d1 * melanger(6.2, 7.4, k)], [cote * .5, .75, d1 * 7], 52);
        if (this.piste.definition.tour) this.rentrer();
        return false;
      case 1: if (d1 > 0) { this.poser(auto, [-cote * .75, 1.32, melanger(-1.3, -.5, k)], [cote * .4, .85, 14], melanger(60, 50, k)); return true; }
        this.poser(auto, [melanger(1.7, .9, k), .72, melanger(5.6, 6.6, k)], [-.2, .9, -6], 52); return true;
      case 5: this.poser(auto, [melanger(.6, -.8, k), melanger(3.9, 2.4, k), melanger(-9.5, -7.2, k)], [0, .7, 7], 58); return true;
      default:
        // Au bord de la piste : la caméra suit et zoome
        c.position.copy(this.poste);
        c.up.set(0, 1, 0);
        // On vise entre la voiture et l'écho le plus proche, et on ouvre assez pour garder les deux
        this.v.copy(auto.position).lerp(this.groupe, .42 * lisser(7, 24, d));
        this.v.y += .65;
        c.lookAt(this.v);
        this.cadrer(borner(2 * Math.atan((3.4 + .36 * this.etendue) / Math.max(d, 4)) * 57.3, 13, 66));
        return false;
    }
  }
  /** Ramène la caméra entre les murets quand la voiture en rase un. */
  private rentrer() {
    const p = this.camera.position, P = this.piste, i = P.reperer(p.x, p.z).indice, l = P.demiLargeur - .7;
    const e = (p.x - P.x[i]) * P.tz[i] - (p.z - P.z[i]) * P.tx[i], ecart = borner(e, -l, l) - e;
    p.x += ecart * P.tz[i]; p.z -= ecart * P.tx[i];
  }

  /** Écho le plus proche : point visé (lissé), sens (devant ou derrière) et côté. */
  private cadrerEchos(auto: Object3D, echos: readonly Pose[]) {
    let d = 34, proche: Pose | null = null;
    for (const p of echos) { const e = Math.hypot(p.x - auto.position.x, p.z - auto.position.z); if (e < d) { d = e; proche = p; } }
    const vise = this.w.copy(auto.position);
    if (proche) vise.set(proche.x, SOL.hauteur(proche.x, proche.z), proche.z);
    // Relatif à la voiture, pour ne pas traîner derrière elle
    vise.sub(auto.position);
    this.relatif.lerp(vise, this.planNeuf ? 1 : .06);
    this.groupe.copy(auto.position).add(this.relatif);
    this.etendue = this.relatif.length();
    if (!this.planNeuf) return;
    this.planNeuf = false;
    const sin = Math.sin(auto.rotation.y), cos = Math.cos(auto.rotation.y);
    this.devant = !proche || vise.x * sin + vise.z * cos > 0 ? 1 : -1;
    this.cote = vise.x * cos - vise.z * sin < 0 ? -1 : 1;
  }
  private readonly w = new Vector3();
  private readonly relatif = new Vector3();
  private readonly groupe = new Vector3();
  private etendue = 0;
  private devant = 1;
  private cote = 1;
  private planNeuf = true;

  private get fixe() { return this.planReplay % 2 === 0; }

  private changerPlan(distance: number, vitesse: number, t: number, moment: boolean) {
    this.planReplay++;
    this.planNeuf = true;
    // Un frôlement mérite un plan embarqué, au plus près des carrosseries
    if (moment && this.fixe) this.planReplay++;
    this.finPlan = t + CONFIG.cinema.plan;
    if (!this.fixe) return;
    const d = distance + borner(vitesse * 1.75, 25, 120), n = this.planReplay / 2, cote = n % 2 ? 1 : -1;
    this.piste.point(d, cote * (this.piste.demiLargeur - 1.3), this.poste);
    this.poste.y = SOL.hauteur(this.poste.x, this.poste.z) + [.45, 2.6, 1.1][n % 3];
  }
}
