import type { Course } from '../course/course';
import type { Vehicule } from '../conduite/vehicule';
import type { Piste } from '../monde/piste';
import { telephone } from '../coeur/appareil';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Mini-carte : le tracé est dessiné une fois, seules les voitures bougent. */
export class Carte {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly fond = document.createElement('canvas');
  private readonly echelle: number;
  private readonly cx: number;
  private readonly cz: number;
  private attente = 0;
  /** Petit écran : trait et repères plus gros. */
  private readonly gros = telephone() ? 1.75 : 1;

  constructor(private readonly toile: HTMLCanvasElement, piste: Piste) {
    const L = toile.width, H = toile.height, { gros } = this, marge = gros > 1 ? 36 : 26;
    const x0 = Math.min(...piste.x), x1 = Math.max(...piste.x), z0 = Math.min(...piste.z), z1 = Math.max(...piste.z);
    this.echelle = Math.min((L - marge * 2) / (x1 - x0), (H - marge * 2) / (z1 - z0));
    this.cx = L / 2 + ((x0 + x1) / 2) * this.echelle;
    this.cz = H / 2 + ((z0 + z1) / 2) * this.echelle;
    this.ctx = toile.getContext('2d')!;
    this.fond.width = L; this.fond.height = H;
    const c = this.fond.getContext('2d')!;
    c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i < piste.n; i += 4) c.lineTo(this.X(piste.x[i]), this.Y(piste.z[i]));
    c.closePath();
    c.strokeStyle = '#050918c0'; c.lineWidth = gros > 1 ? 32 : 17; c.stroke();
    c.strokeStyle = '#8fa3d6'; c.lineWidth = gros > 1 ? 14 : 6; c.stroke();
    // Ligne de départ
    c.save();
    c.translate(this.X(piste.x[0]), this.Y(piste.z[0]));
    c.rotate(Math.atan2(-piste.tz[0], -piste.tx[0]));
    c.fillStyle = '#fff'; c.fillRect(-2.5 * gros, -11 * gros, 5 * gros, 22 * gros);
    c.restore();
  }

  /** Avant (z) vers le haut ; +x est à gauche, comme en conduite. */
  private X(x: number) { return this.cx - x * this.echelle; }
  private Y(z: number) { return this.cz - z * this.echelle; }

  mettreAJour(course: Course, v: Vehicule, dt: number) {
    if ((this.attente -= dt) > 0) return;
    this.attente = 1 / 30;
    const c = this.ctx, { gros } = this;
    c.clearRect(0, 0, this.toile.width, this.toile.height);
    c.drawImage(this.fond, 0, 0);
    for (const e of course.echos) {
      c.globalAlpha = e.solide ? 1 : .55;
      c.fillStyle = hex(e.couleur);
      c.beginPath(); c.arc(this.X(e.pose.x), this.Y(e.pose.z), 8 * gros, 0, 7); c.fill();
      c.strokeStyle = '#050918'; c.lineWidth = 2 * gros; c.stroke();
    }
    c.globalAlpha = 1;
    // Joueur : flèche blanche orientée
    c.save();
    c.translate(this.X(v.x), this.Y(v.z));
    if (gros > 1) { c.fillStyle = '#19e3ff73'; c.beginPath(); c.arc(0, 0, 36, 0, 7); c.fill(); c.scale(gros, gros); }
    c.rotate(-v.cap);
    c.beginPath(); c.moveTo(0, -15); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath();
    c.fillStyle = '#fff'; c.strokeStyle = '#050918'; c.lineWidth = 3; c.stroke(); c.fill();
    c.restore();
  }
}
