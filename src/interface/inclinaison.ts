import { CONFIG } from '../config';
import { inclinaison } from '../coeur/direction';
import { borner } from '../coeur/maths';

/** Réponse du capteur : prêt, refusé par le joueur, absent, ou réservé aux adresses sécurisées. */
export type Acces = 'pret' | 'refus' | 'absent' | 'adresse';
type Demande = { requestPermission?: () => Promise<'granted' | 'denied'> };

const angleEcran = () => (screen.orientation as ScreenOrientation | undefined)?.angle ?? (window as { orientation?: number }).orientation ?? 0;

/** Le téléphone tenu comme un volant : mesure lissée, et position neutre. */
export class Inclinaison {
  /** Vrai quand le capteur répond. */
  pret = false;
  private angle: number | null = null;
  private neutre = 0;
  private ecran = 0;
  private instant = 0;
  private premier = () => {};

  private readonly mesurer = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const ecran = angleEcran(), a = inclinaison(e.beta, e.gamma, ecran), dt = (e.timeStamp - this.instant) / 1000;
    // Téléphone retourné dans l'autre sens du paysage : on repart de l'horizontale
    if (this.angle === null || ecran !== this.ecran || dt > .5) { if (this.angle !== null && ecran !== this.ecran) this.neutre = 0; this.angle = a; }
    else this.angle += (a - this.angle) * (1 - Math.exp(-Math.max(dt, 0) / CONFIG.tactile.inclinaison.lissage));
    this.ecran = ecran;
    this.instant = e.timeStamp;
    this.pret = true;
    this.premier();
  };

  /** À appeler pendant un appui : l'iPhone ne montre sa demande d'autorisation qu'à ce moment. */
  async demarrer(): Promise<Acces> {
    if (this.pret) return 'pret';
    if (!isSecureContext) return 'adresse';
    if (typeof DeviceOrientationEvent === 'undefined') return 'absent';
    const demander = (DeviceOrientationEvent as unknown as Demande).requestPermission;
    if (demander) {
      try { if (await demander.call(DeviceOrientationEvent) !== 'granted') return 'refus'; } catch { return 'refus'; }
    }
    addEventListener('deviceorientation', this.mesurer);
    // Certains appareils annoncent un capteur qui ne répond jamais
    await new Promise<void>((r) => { this.premier = r; setTimeout(r, CONFIG.tactile.inclinaison.attente); });
    if (!this.pret) this.arreter();
    return this.pret ? 'pret' : 'absent';
  }

  arreter() {
    removeEventListener('deviceorientation', this.mesurer);
    this.pret = false;
    this.angle = null;
  }

  /** La position actuelle devient « tout droit ». */
  recentrer() { const m = CONFIG.tactile.inclinaison.neutreMax; this.neutre = borner(this.angle ?? 0, -m, m); }

  /** Geste, de -1 (à gauche) à 1 (à droite), à fond. */
  get geste() { return this.angle === null ? 0 : (this.angle - this.neutre) / CONFIG.tactile.inclinaison.course; }
}
