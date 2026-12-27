import { PerspectiveCamera, Vector3 } from 'three';
import { CONFIG } from '../config';
import { amortir, angle, borner } from '../coeur/maths';
import { SOL } from '../monde/commun';
import type { Vehicule } from '../conduite/vehicule';

/** Caméra de poursuite : recule et élargit avec la vitesse, pivote en drift, vibre à fond. */
export class CameraPoursuite {
  readonly camera = new PerspectiveCamera(CONFIG.camera.champ, 1, 0.2, 620);
  private cap = 0;
  private distance: number = CONFIG.camera.distance;
  private champ: number = CONFIG.camera.champ;
  private decalage = 0;
  private roulis = 0;
  private secousse = 0;
  private temps = 0;
  /** Réglages du circuit : champ et hauteur ajoutés. */
  ajout: { champ: number; hauteur: number } = { champ: 0, hauteur: 0 };
  private readonly cible = new Vector3();
  /** Respecte le réglage système « réduire les animations ». */
  private readonly calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

  replacer(v: Vehicule) { this.cap = v.cap; this.decalage = this.roulis = this.secousse = 0; this.distance = CONFIG.camera.distance; }

  mettreAJour(v: Vehicule, x: number, z: number, dt: number, choc: number) {
    const C = CONFIG.camera;
    this.temps += dt;
    const f = borner(v.vitesse / CONFIG.conduite.vitesseMax, 0, 1.2);
    const nitro = v.nitroActive ? 1 : 0;

    this.cap += angle(v.trajectoire + v.glisse * C.pivotDrift - this.cap) * (1 - Math.exp(-C.suiviRotation * dt));
    this.distance = amortir(this.distance, C.distance + C.distanceVitesse * f + C.distanceNitro * nitro, nitro ? 7 : 3.5, dt);
    this.champ = amortir(this.champ, C.champ + (C.champVitesse + this.ajout.champ) * f * f + C.champNitro * nitro, nitro ? 8 : 3.5, dt);
    this.decalage = amortir(this.decalage, v.glisse * C.decalageDrift, 4.5, dt);
    this.roulis = amortir(this.roulis, -borner(v.glisse / CONFIG.conduite.drift.angleBraque, -1, 1) * C.roulisDrift, 4, dt);
    this.secousse = Math.max(amortir(this.secousse, 0, 7, dt), choc > 2 ? Math.min(choc / 20, 1) : 0);

    const sin = Math.sin(this.cap), cos = Math.cos(this.cap);
    const cam = this.camera;
    cam.position.set(x - sin * this.distance + cos * this.decalage * .35, C.hauteur + (C.hauteurVitesse + this.ajout.hauteur) * f, z - cos * this.distance - sin * this.decalage * .35);
    this.cible.set(x + sin * C.viseeAvant + cos * this.decalage, C.viseeHauteur, z + cos * C.viseeAvant - sin * this.decalage);

    if (!this.calme) {
      const a = C.vibration * borner((f - .72) / .3, 0, 1) * (1 + nitro) + C.vibrationChoc * this.secousse;
      const t = this.temps;
      cam.position.x += (Math.sin(t * 61) + Math.sin(t * 37.3)) * a * .5;
      cam.position.y += (Math.sin(t * 53.7) + Math.sin(t * 41.1)) * a * .5;
    }
    // Relief : la caméra et le point visé suivent chacun le terrain
    cam.position.y += SOL.hauteur(cam.position.x, cam.position.z);
    this.cible.y += SOL.hauteur(this.cible.x, this.cible.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.cible);
    cam.rotateZ(this.roulis);
    // En portrait, on élargit pour garder la route visible sur les côtés.
    const c = cam.aspect < 1.2 ? 1 + (1.2 - cam.aspect) * .45 : 1;
    cam.fov = Math.min(this.champ * c, 104);
    cam.updateProjectionMatrix();
  }
}
