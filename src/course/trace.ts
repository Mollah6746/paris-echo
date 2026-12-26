import { angle, melanger } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';

/** État d'une voiture à un instant donné. */
export interface Pose {
  x: number; z: number; trajectoire: number; glisse: number; vitesse: number; direction: number;
  /** Distance depuis la ligne et écart à l'axe de la piste. */
  distance: number; ecart: number;
  nitro: boolean; frein: boolean; drift: boolean;
}
export const poseVide = (): Pose => ({ x: 0, z: 0, trajectoire: 0, glisse: 0, vitesse: 0, direction: 0, distance: 0, ecart: 0, nitro: false, frein: false, drift: false });

const N = 9;

/** Enregistre la conduite à chaque pas de simulation, et la relit à n'importe quel instant. */
export class Trace {
  private d = new Float32Array(N * 120 * 40);
  n = 0;

  constructor(private readonly pas: number) {}

  /** Durée couverte par les échantillons. */
  get etendue() { return Math.max(0, this.n - 1) * this.pas; }

  ajouter(v: Vehicule) {
    if ((this.n + 1) * N > this.d.length) {
      const plus = new Float32Array(this.d.length * 2);
      plus.set(this.d);
      this.d = plus;
    }
    const d = this.d;
    let o = this.n++ * N;
    d[o++] = v.x; d[o++] = v.z; d[o++] = v.trajectoire; d[o++] = v.glisse; d[o++] = v.vitesse; d[o++] = v.direction;
    d[o++] = v.repere.distance; d[o++] = v.repere.ecart;
    d[o] = (v.nitroActive ? 1 : 0) | (v.frein > 0 ? 2 : 0) | (v.drift ? 4 : 0);
  }

  lire(t: number, p: Pose): Pose {
    const f = Math.max(0, Math.min(this.n - 1, t / this.pas)), i = Math.floor(f), d = this.d, a = i * N;
    const b = Math.min(i + 1, this.n - 1) * N;
    // Un replacement est un saut : on ne traverse pas la ville entre deux échantillons.
    const k = Math.hypot(d[b] - d[a], d[b + 1] - d[a + 1]) > 4 ? 0 : f - i;
    p.x = melanger(d[a], d[b], k);
    p.z = melanger(d[a + 1], d[b + 1], k);
    p.trajectoire = d[a + 2] + angle(d[b + 2] - d[a + 2]) * k;
    p.glisse = melanger(d[a + 3], d[b + 3], k);
    p.vitesse = melanger(d[a + 4], d[b + 4], k);
    p.direction = melanger(d[a + 5], d[b + 5], k);
    p.distance = d[a + 6];
    p.ecart = melanger(d[a + 7], d[b + 7], k);
    const m = d[a + 8];
    p.nitro = (m & 1) > 0; p.frein = (m & 2) > 0; p.drift = (m & 4) > 0;
    return p;
  }
}
