import { CONFIG, type Profil } from '../config';
import { angle, avancerVers, borner, melanger } from '../coeur/maths';
import type { Piste, Reperage } from '../monde/piste';

export interface Commandes {
  /** -1 = droite, +1 = gauche. */
  direction: number;
  /** De 0 à 1 : au clavier et au doigt, tout ou rien ; à la manette, selon la pression. */
  gaz: number;
  frein: number;
  drift: boolean;
  nitro: boolean;
}

export const COMMANDES_NEUTRES: Commandes = { direction: 0, gaz: 0, frein: 0, drift: false, nitro: false };

/**
 * Physique arcade. On sépare la trajectoire (où la voiture va) de l'angle de glisse
 * (où pointe son nez). En drift, l'angle est piloté par un ressort : il ne peut pas
 * partir en tête-à-queue, et la direction dose à la fois l'angle et le rayon du virage.
 */
export class Vehicule {
  x = 0;
  z = 0;
  trajectoire = 0;
  glisse = 0;
  glisseVitesse = 0;
  vitesse = 0;
  direction = 0;
  /** Sens du drift : +1 gauche, -1 droite, 0 aucun. */
  drift = 0;
  tempsDrift = 0;
  nitro: number = CONFIG.conduite.nitro.depart;
  nitroActive = false;
  relance = 0;
  /** Aspiration derrière un écho, de 0 à 1. */
  aspiration = 0;
  frein = 0;
  accelLongitudinale = 0;
  accelLaterale = 0;
  /** Contact avec un mur pendant ce pas : vitesse d'impact, côté (+1 gauche) et frottement. */
  choc = 0;
  coteMur = 0;
  repere: Reperage;
  private tempsContre = 0;
  private dernierMur = 0;
  private delaiMur = 0;

  constructor(private readonly piste: Piste, private readonly profil: Profil = CONFIG.voitures.nocturne.profil) {
    this.repere = piste.reperer(0, 0);
    this.placer(0, 0);
  }

  get cap() { return this.trajectoire + this.glisse; }

  placer(distance: number, ecart: number) {
    const p = this.piste.point(distance, ecart);
    this.x = p.x;
    this.z = p.z;
    this.repere = this.piste.reperer(p.x, p.z);
    this.trajectoire = this.repere.cap;
    this.glisse = this.glisseVitesse = this.vitesse = this.direction = 0;
    this.drift = this.tempsDrift = this.relance = this.tempsContre = this.dernierMur = this.delaiMur = 0;
    this.accelLongitudinale = this.accelLaterale = this.choc = this.coteMur = 0;
    this.nitroActive = false;
    this.aspiration = 0;
  }

  avancer(dt: number, cmd: Commandes) {
    const C = CONFIG.conduite, D = C.drift;
    const vitesseAvant = this.vitesse;

    const contre = cmd.direction * this.direction < 0;
    const taux = cmd.direction === 0 || contre ? C.directionRetour : C.directionMontee;
    this.direction = avancerVers(this.direction, cmd.direction, taux * dt);

    this.gererDrift(dt, cmd);

    // --- Rotation de la trajectoire
    const v = this.vitesse, va = Math.abs(v);
    let rotation: number, angleVise: number, frequence: number, amorti: number;
    if (this.drift) {
      const s = this.direction * this.drift;
      const part = s >= 0 ? melanger(D.partNeutre, D.partBraque, s) : melanger(D.partNeutre, D.partContre, -s);
      const angleDrift = s >= 0 ? melanger(D.angleNeutre, D.angleBraque, s) : melanger(D.angleNeutre, D.angleContre, -s);
      // La trajectoire s'enroule à mesure que la voiture se met en travers.
      const engagement = borner(0.45 + (0.55 * this.glisse * this.drift) / D.angleNeutre, 0.3, 1);
      const limite = Math.min(C.rotationMax, ((D.accelLaterale + D.appui * va) * this.profil.drift) / Math.max(va, 1));
      rotation = this.drift * part * limite * engagement * (cmd.gaz > 0 ? 1 : D.leverDePied);
      angleVise = this.drift * angleDrift;
      frequence = D.frequence;
      amorti = D.amorti;
    } else {
      const limite = Math.min(va / C.rayonBraquageMin, C.rotationMax, ((C.accelLaterale + C.appui * va) * this.profil.adherence) / Math.max(va, 1));
      rotation = this.direction * limite * Math.sign(v);
      angleVise = this.direction * 0.05 * borner(v / 30, 0, 1);
      frequence = D.frequenceSortie;
      amorti = D.amortiSortie;
      // Reprise d'adhérence : la trajectoire rejoint le nez, sans changer le cap.
      if (Math.abs(this.glisse) > 0.07) {
        const d = this.glisse * D.accroche * dt;
        this.trajectoire += d;
        this.glisse -= d;
      }
    }
    this.trajectoire = angle(this.trajectoire + rotation * dt);
    this.accelLaterale = rotation * v;

    this.glisseVitesse += (frequence * frequence * (angleVise - this.glisse) - 2 * amorti * frequence * this.glisseVitesse) * dt;
    this.glisse += this.glisseVitesse * dt;

    this.gererVitesse(dt, cmd);
    // En côte on peine, en descente on file ; à l'arrêt la voiture ne recule pas.
    if (this.repere.pente && Math.abs(this.vitesse) > 2) this.vitesse -= 9.81 * C.pente * this.repere.pente * Math.cos(this.trajectoire - this.repere.cap) * dt;

    this.x += Math.sin(this.trajectoire) * this.vitesse * dt;
    this.z += Math.cos(this.trajectoire) * this.vitesse * dt;
    this.gererMurs(dt);
    this.accelLongitudinale = (this.vitesse - vitesseAvant) / dt;
  }

  private gererDrift(dt: number, cmd: Commandes) {
    const D = CONFIG.conduite.drift;
    this.delaiMur -= dt;
    const assezVite = this.vitesse > D.vitesseMin;
    if (!this.drift) {
      // Inutile de relancer un drift vers le mur qu'on vient de toucher.
      const versMur = this.delaiMur > 0 && Math.sign(cmd.direction) === this.dernierMur;
      if (cmd.drift && assezVite && Math.abs(cmd.direction) > D.directionMin && !versMur) {
        this.drift = Math.sign(cmd.direction);
        this.tempsDrift = this.tempsContre = 0;
      }
      return;
    }
    this.tempsDrift += dt;
    this.tempsContre = cmd.direction * this.drift < -0.5 ? this.tempsContre + dt : 0;
    if (!cmd.drift || this.vitesse < D.vitesseMin * 0.8) this.finirDrift();
    else if (this.tempsContre > D.delaiInversion) {
      this.drift = -this.drift;
      this.tempsContre = 0;
    }
  }

  private finirDrift() {
    const D = CONFIG.conduite.drift;
    if (this.vitesse > D.vitesseMin) this.relance = Math.min(this.tempsDrift * D.relanceParSeconde, D.relanceMax);
    this.drift = 0;
    this.tempsDrift = 0;
  }

  private gererVitesse(dt: number, cmd: Commandes) {
    const C = CONFIG.conduite, N = C.nitro;
    const travers = borner(Math.abs(this.glisse) / C.drift.angleBraque, 0, 1);

    if (!cmd.nitro || this.nitro <= 0 || this.vitesse < 0) this.nitroActive = false;
    else if (this.nitro > N.seuilDeclenchement) this.nitroActive = true;
    if (this.nitroActive) this.nitro = Math.max(0, this.nitro - N.consommation * dt);
    else if (this.drift) this.nitro = Math.min(1, this.nitro + this.profil.nitro * N.gainDrift * travers * borner(this.vitesse / 40, 0.4, 1.2) * dt);

    this.frein = cmd.frein;
    if (cmd.frein > 0) {
      this.vitesse = this.vitesse > 0.2
        ? Math.max(0, this.vitesse - C.freinage * cmd.frein * dt)
        : Math.max(-C.vitesseMarcheArriere, this.vitesse - 9 * dt);
      return;
    }
    const A = this.piste.aspiration;
    // Gâchette à moitié pressée : on pousse moins, et l'on se stabilise moins vite
    const dose = this.nitroActive || cmd.gaz <= 0 ? 1 : 0.3 + 0.7 * cmd.gaz;
    const plafond = this.profil.vitesse * (1 + A.vitesse * this.aspiration) * (this.nitroActive ? C.vitesseMaxNitro : C.vitesseMax)
      * (1 - C.drift.perteVitesse * travers - 0.05 * Math.abs(this.direction)) * dose;
    if (cmd.gaz > 0 || this.nitroActive) {
      let a: number = C.acceleration * this.profil.acceleration * dose;
      if (this.nitroActive) a += N.acceleration;
      a += A.acceleration * this.aspiration;
      if (this.relance > 0) { a += C.drift.relanceAcceleration; this.relance -= dt; }
      if (this.vitesse < plafond) {
        const reste = 1 - Math.pow(Math.max(this.vitesse, 0) / plafond, 2.2);
        this.vitesse = Math.min(plafond, this.vitesse + a * Math.max(reste, 0.02) * dt);
      } else this.vitesse -= (this.vitesse - plafond) * 0.9 * dt;
    } else {
      this.vitesse = avancerVers(this.vitesse, 0, (C.freinMoteur + 0.06 * Math.abs(this.vitesse)) * dt);
    }
  }

  private gererMurs(dt: number) {
    const C = CONFIG.conduite, M = C.murs;
    this.choc = 0;
    this.coteMur = 0;
    let r = this.piste.reperer(this.x, this.z, this.repere.indice);
    const travers = Math.abs(Math.sin(this.cap - r.cap));
    const encombrement = Math.min(C.demiLargeur + (C.demiLongueur - C.demiLargeur) * travers, 1.75);
    const limite = this.piste.demiLargeur - encombrement;
    if (Math.abs(r.ecart) > limite) {
      const cote = Math.sign(r.ecart);
      const sin = Math.sin(r.cap), cos = Math.cos(r.cap);
      const correction = r.ecart - cote * limite;
      this.x -= cos * correction;
      this.z += sin * correction;
      this.coteMur = this.dernierMur = cote;
      this.delaiMur = M.delaiDrift;
      // Drifter vers le mur ne ferait qu'ouvrir l'angle ; le frôler par l'arrière reste permis.
      if (this.drift === cote) { this.drift = 0; this.tempsDrift = 0; }
      const vx = Math.sin(this.trajectoire) * this.vitesse, vz = Math.cos(this.trajectoire) * this.vitesse;
      let vt = vx * sin + vz * cos;
      let vn = (vx * cos - vz * sin) * cote;
      if (vn > 0) {
        this.choc = vn;
        vt -= Math.sign(vt) * Math.min(Math.abs(vt), vn * M.frottement);
        vn = -vn * M.rebond;
        const cap = this.cap;
        const nx = sin * vt + cos * cote * vn, nz = cos * vt - sin * cote * vn;
        const sens = this.vitesse < 0 ? -1 : 1;
        this.vitesse = Math.hypot(nx, nz) * sens;
        if (Math.abs(this.vitesse) > 0.5) {
          this.trajectoire = Math.atan2(nx * sens, nz * sens);
          this.glisse = borner(angle(cap - this.trajectoire), -M.angleMax, M.angleMax);
          // Le nez est chassé par le mur.
          if (this.glisse * cote > 0.1) this.glisseVitesse = cote * Math.min(cote * this.glisseVitesse, -Math.min(this.choc * M.chasse, 6));
        }
        if (this.choc > M.chocFort && this.drift) { this.drift = 0; this.tempsDrift = 0; }
      }
      // Le mur redresse doucement la voiture : jamais bloqué le nez dedans.
      if (this.vitesse > 0 && Math.cos(this.trajectoire - r.cap) > 0) {
        this.trajectoire = angle(this.trajectoire + angle(r.cap - this.trajectoire) * Math.min(1, M.redressement * dt));
      }
      r = this.piste.reperer(this.x, this.z, r.indice);
    }
    this.repere = r;
  }
}
