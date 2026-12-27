import { CONFIG } from '../config';
import { angle, avancerVers, borner, melanger } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import type { Piste } from '../monde/piste';
import { Echo } from './echo';
import type { Records } from './records';
import { Trace } from './trace';

export type Evenement =
  | { type: 'depart' }
  | { type: 'tour'; numero: number; temps: number; ecart: number | null; record: boolean }
  | { type: 'naissance'; echo: Echo }
  | { type: 'choc'; echo: Echo; perte: number }
  /** Contact léger, flanc contre flanc. */
  | { type: 'glissement'; echo: Echo }
  | { type: 'frolement'; echo: Echo; serie: number }
  | { type: 'elan'; echo: Echo }
  | { type: 'fin' };

/** De quoi rejouer le dernier tour : la voiture, l'âge des échos à son début et ses moments forts. */
export interface DernierTour { trace: Trace; ages: number[]; moments: number[] }

const PAS_REPERES = 10;
const DEMI = CONFIG.conduite.demiLongueur - CONFIG.conduite.demiLargeur;

/** Distance entre un point et le segment central d'une voiture. */
function pointVoiture(px: number, pz: number, x: number, z: number, sin: number, cos: number) {
  const t = borner((px - x) * sin + (pz - z) * cos, -DEMI, DEMI);
  return Math.hypot(px - x - sin * t, pz - z - cos * t);
}

/** Jeu entre deux carrosseries, vues comme deux capsules (négatif = contact). */
export function jeuEntre(ax: number, az: number, capA: number, bx: number, bz: number, capB: number) {
  const sa = Math.sin(capA), ca = Math.cos(capA), sb = Math.sin(capB), cb = Math.cos(capB);
  let d = Infinity;
  for (const s of [DEMI, -DEMI]) {
    d = Math.min(d, pointVoiture(ax + sa * s, az + ca * s, bx, bz, sb, cb), pointVoiture(bx + sb * s, bz + cb * s, ax, az, sa, ca));
  }
  return d - 2 * CONFIG.conduite.demiLargeur;
}

/** Règles de la course : tours, chrono, échos, contacts et récompenses. Aucun affichage ici. */
export class Course {
  phase: 'elan' | 'course' | 'fin' = 'elan';
  tour = 1;
  /** Chrono du tour en cours. */
  temps = 0;
  readonly tours: number[] = [];
  readonly echos: Echo[] = [];
  frolements = 0;
  chocs = 0;
  serie = 0;
  meilleureSerie = 0;
  contresens = false;
  /** Écho dont on prend l'aspiration. */
  aspire: Echo | null = null;
  /** Secondes d’aspiration pleine encore dues, après avoir doublé un écho depuis son sillage. */
  elan = 0;
  /** Lus puis vidés par l'affichage, à chaque image. */
  readonly evenements: Evenement[] = [];
  /** Distance signée parcourue depuis la ligne ; reculer la fait diminuer. */
  private progression = 0;
  private distanceAvant = 0;
  private trace = new Trace(CONFIG.simulation.pas);
  private reperes: number[] = [0];
  private finSerie = 0;
  private horloge = 0;
  private dernierChoc = -99;
  /** Rempli à l'arrivée. */
  dernierTour: DernierTour | null = null;
  private ages: number[] = [];
  private moments: number[] = [];

  constructor(private readonly piste: Piste, private readonly records: Records) {}

  get total() { return this.tours.reduce((a, b) => a + b, 0); }

  /** Place la voiture sur l'élan et remet tout à zéro. */
  commencer(v: Vehicule) {
    v.placer(this.piste.longueur - CONFIG.course.elan, 0);
    v.nitro = CONFIG.conduite.nitro.depart;
    this.phase = 'elan';
    this.tour = 1;
    this.temps = this.frolements = this.chocs = this.serie = this.meilleureSerie = this.finSerie = this.horloge = 0;
    this.tours.length = this.echos.length = this.evenements.length = 0;
    this.dernierChoc = -99;
    this.aspire = null;
    this.elan = 0;
    this.contresens = false;
    this.dernierTour = null;
    this.ages = [];
    this.moments = [];
    this.trace = new Trace(CONFIG.simulation.pas);
    this.reperes = [0];
    this.distanceAvant = v.repere.distance;
    this.progression = v.repere.distance - this.piste.longueur;
  }

  /** Après un replacement : rien ne peut toucher la voiture pendant un instant. */
  proteger(duree: number = CONFIG.echos.graceLigne) {
    for (const e of this.echos) { e.solide = false; e.traversableJusqua = Math.max(e.traversableJusqua, e.age + duree); }
  }

  /** À appeler après chaque pas de la voiture. */
  avancer(dt: number, v: Vehicule) {
    const L = this.piste.longueur;
    this.horloge += dt;
    let d = v.repere.distance - this.distanceAvant;
    if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
    this.distanceAvant = v.repere.distance;
    this.progression += d;
    this.contresens = v.vitesse * Math.cos(v.trajectoire - v.repere.cap) < -2;
    for (const e of this.echos) e.avancer(dt);

    if (this.phase === 'elan') {
      if (this.progression >= 0) {
        this.phase = 'course';
        this.temps = d > 0 ? dt * Math.min(1, this.progression / d) : 0;
        this.trace.ajouter(v);
        this.evenements.push({ type: 'depart' });
      }
      return;
    }
    if (this.phase === 'course') {
      this.temps += dt;
      this.trace.ajouter(v);
      const fait = this.progression - (this.tour - 1) * L;
      while (this.reperes.length * PAS_REPERES <= Math.min(fait, L - 1)) this.reperes.push(this.temps);
      if (fait >= L) this.boucler(v, d > 0 ? dt * Math.min(1, (fait - L) / d) : 0);
    }
    this.rencontrer(dt, v);
  }

  private boucler(v: Vehicule, reste: number) {
    const temps = this.temps - reste, reference = this.records.tour;
    const record = !reference || temps < reference.temps;
    this.tours.push(temps);
    this.evenements.push({ type: 'tour', numero: this.tour, temps, ecart: reference ? temps - reference.temps : null, record });
    if (record) this.records.proposerTour({ temps, reperes: this.reperes });
    if (this.tour >= CONFIG.course.tours) {
      this.phase = 'fin';
      this.dernierTour = { trace: this.trace, ages: this.ages, moments: this.moments };
      this.records.proposerCourse(this.total);
      this.evenements.push({ type: 'fin' });
      return;
    }
    const e = new Echo(this.tour, this.trace, temps, this.choisirAvance(v));
    this.proteger();
    this.echos.push(e);
    this.evenements.push({ type: 'naissance', echo: e });
    this.trace = new Trace(CONFIG.simulation.pas);
    this.trace.ajouter(v);
    this.reperes = [0];
    this.temps = reste;
    this.ages = this.echos.map((x) => x.age);
    this.moments = [];
    this.tour++;
  }

  /** Première place devant la voiture qui ne tombe pas sur un autre écho. */
  private choisirAvance(v: Vehicule) {
    const E = CONFIG.echos;
    return E.avances.find((a) => this.echos.every((e) => Math.abs(this.ecartPiste(e, v) - a * v.vitesse) > E.placeLibre)) ?? E.avances[E.avances.length - 1];
  }

  /** Distance le long de la piste jusqu'à l'écho, positive devant. */
  private ecartPiste(e: Echo, v: Vehicule) {
    const L = this.piste.longueur, d = (((e.pose.distance - v.repere.distance) % L) + L) % L;
    return d > L / 2 ? d - L : d;
  }

  /** Avance (négative) ou retard du tour en cours sur le meilleur tour connu, au même endroit de la piste. */
  get ecart(): number | null {
    const r = this.records.tour?.reperes;
    if (!r || this.phase !== 'course') return null;
    const f = (this.progression - (this.tour - 1) * this.piste.longueur) / PAS_REPERES, i = Math.floor(f);
    if (i < 1 || i + 1 >= r.length) return null;
    return this.temps - (r[i] + (r[i + 1] - r[i]) * (f - i));
  }

  private rencontrer(dt: number, v: Vehicule) {
    const E = CONFIG.echos, A = this.piste.aspiration, sin = Math.sin(v.trajectoire), cos = Math.cos(v.trajectoire);
    // Arrêté, à contresens ou course finie : tout se traverse.
    const contact = this.phase === 'course' && v.vitesse > E.vitesseMinContact && !this.contresens;
    let aspire: Echo | null = null;
    for (const e of this.echos) {
      const p = e.pose, dx = p.x - v.x, dz = p.z - v.z, avant = e.devant;
      e.devant = dx * sin + dz * cos;
      e.gauche = dx * cos - dz * sin;
      e.distance = this.ecartPiste(e, v);
      const relative = p.vitesse * Math.cos(p.trajectoire - v.trajectoire) - v.vitesse;
      e.approche = -Math.sign(e.devant) * relative;
      const loin = Math.abs(e.devant) > 45 || Math.abs(e.gauche) > 20;
      e.jeu = loin ? 99 : jeuEntre(v.x, v.z, v.cap, p.x, p.z, p.trajectoire + p.glisse);
      e.proche = false;
      if (!contact || e.age < e.traversableJusqua) { e.solide = false; continue; }
      // Il ne redevient solide qu'une fois dégagé : jamais de choc surgi de nulle part.
      if (!e.solide) { if (e.jeu < E.degagement) continue; e.solide = true; }

      const croise = avant * e.devant <= 0 && avant !== e.devant;
      if (e.jeu < -E.tolerance) {
        if (croise) e.croiseTouche = true;
        const G = E.glissement, versLui = p.vitesse * Math.sin(p.trajectoire - v.trajectoire) * -Math.sign(e.gauche);
        const l = Math.abs(e.gauche), coin = l > 2 * CONFIG.conduite.demiLargeur - E.choc.coin && Math.abs(relative) < E.choc.relativeCoin;
        const cote = (coin || (l > 1.1 && Math.abs(e.devant) < 4)) && versLui < G.vitesseLaterale;
        // Rattrapé par l'arrière : ce n'est pas le joueur qui a foncé, il est seulement bousculé
        if (!cote && e.devant < -1 && relative > 0) { this.bousculer(e, v); continue; }
        if (cote && (e.tempsGlisse += dt) < G.dureeMax) this.glisser(e, v, dt); else this.heurter(e, v, relative, cote);
        continue;
      }
      if (e.jeu > .25) e.tempsGlisse = 0;
      const F = E.frolement;
      e.proche = Math.abs(e.devant) < 5.5 && e.jeu < F.ecartMax;
      const flanc = Math.abs(e.devant) < F.longueur && e.jeu < F.ecartMax;
      e.tempsFlanc = flanc ? e.tempsFlanc + dt : 0;
      if (Math.abs(e.devant) > 6 || e.jeu > F.ecartMax + .6) { e.pretFrolement = true; e.croiseTouche = false; }
      if (flanc && e.pretFrolement && (croise || e.croiseTouche || e.tempsFlanc > F.tenue) && this.horloge - e.dernierFrolement > F.delai) this.froler(e, v);

      // Aspiration : couloir d'air derrière l'écho
      if (v.vitesse > A.vitesseMin && p.vitesse > A.vitesseMin && e.distance > A.min && e.distance < A.max
        && (!aspire || e.distance < aspire.distance)) {
        // Mesurée le long de la piste : on garde le sillage en virage
        if (Math.abs(p.ecart - v.repere.ecart) < A.largeur + A.ouverture * e.distance) aspire = e;
      }
    }
    this.aspire = aspire;
    this.elan = v.vitesse > A.vitesseMin ? Math.max(0, this.elan - dt) : 0;
    if (A.elan) for (const e of this.echos) {
      if (e === aspire) e.sillage = Math.min(A.charge, e.sillage + dt);
      else if (e.solide && e.sillage >= A.charge * .8 && e.distance < -.5 && e.distance > -12) {
        this.elan = A.elan;
        e.sillage = 0;
        this.evenements.push({ type: 'elan', echo: e });
      } else if (Math.abs(e.distance) > A.min) e.sillage = Math.max(0, e.sillage - dt * .25);
    }
    const vise = this.elan > 0 ? 1 : aspire ? melanger(1, A.forceLoin, aspire.distance / A.max) : 0;
    v.aspiration = avancerVers(v.aspiration, vise, vise > v.aspiration ? dt / A.montee : dt / A.descente);
    if (aspire && A.nitro && !v.nitroActive) v.nitro = Math.min(1, v.nitro + A.nitro * v.aspiration * dt);
    if (this.serie && this.horloge > this.finSerie) this.serie = 0;
  }

  /** Contact léger de côté : on est repoussé contre le flanc, on frotte un peu, la série continue. */
  private glisser(e: Echo, v: Vehicule, dt: number) {
    const G = CONFIG.echos.glissement, s = Math.sign(e.gauche), pousse = Math.min(-e.jeu - CONFIG.echos.tolerance, .12);
    v.x -= Math.cos(v.trajectoire) * s * pousse;
    v.z += Math.sin(v.trajectoire) * s * pousse;
    v.vitesse = Math.max(0, v.vitesse - G.frottement * dt);
    // Toucher n'est pas frôler, mais se dégager d'un contact léger peut encore donner un frôlement
    e.tempsFlanc = 0;
    if (this.horloge - e.dernierGlissement > .6) {
      v.vitesse = Math.max(0, v.vitesse - G.choc);
      v.trajectoire = angle(v.trajectoire - s * G.deviation);
      this.moments.push(this.temps);
      this.evenements.push({ type: 'glissement', echo: e });
    }
    e.dernierGlissement = this.horloge;
  }

  /** Heurté par un écho plus rapide : une secousse, puis il passe au travers. */
  private bousculer(e: Echo, v: Vehicule) {
    v.vitesse = Math.max(0, v.vitesse - CONFIG.echos.glissement.choc);
    this.traverser(e);
    this.moments.push(this.temps);
    this.evenements.push({ type: 'glissement', echo: e });
  }

  private traverser(e: Echo) { e.solide = e.croiseTouche = false; e.tempsGlisse = 0; e.traversableJusqua = e.age + CONFIG.echos.graceChoc; }

  /** Perte de vitesse franche, mais l'écho devient aussitôt traversable : on n'est jamais bloqué. */
  private heurter(e: Echo, v: Vehicule, relative: number, coince: boolean) {
    const C = CONFIG.echos.choc;
    this.traverser(e);
    // Coincé contre un mur, ou choc à l'instant avec un autre écho : il se laisse simplement traverser
    if (coince || this.horloge - this.dernierChoc < CONFIG.echos.pauseChoc) return;
    this.dernierChoc = this.horloge;
    const perte = Math.min(borner(C.perteMin + Math.abs(relative) * C.partRelative, C.perteMin, C.perteMax), v.vitesse * .5);
    v.vitesse -= perte;
    v.trajectoire = angle(v.trajectoire - Math.sign(e.gauche || 1) * C.deviation);
    v.relance = v.aspiration = this.elan = 0;
    this.chocs++;
    this.moments.push(this.temps);
    this.serie = 0;
    this.evenements.push({ type: 'choc', echo: e, perte });
  }

  private froler(e: Echo, v: Vehicule) {
    const F = CONFIG.echos.frolement;
    e.dernierFrolement = this.horloge;
    e.pretFrolement = e.croiseTouche = false;
    this.frolements++;
    this.moments.push(this.temps);
    this.serie++;
    this.meilleureSerie = Math.max(this.meilleureSerie, this.serie);
    this.finSerie = this.horloge + F.dureeSerie;
    v.nitro = Math.min(1, v.nitro + F.gains[Math.min(this.serie, F.gains.length) - 1]);
    this.evenements.push({ type: 'frolement', echo: e, serie: this.serie });
  }

  /** Écho devant, dans l'axe, que l'on va percuter si rien ne change. */
  get obstacle(): Echo | null {
    const A = CONFIG.echos.alerte;
    let m: Echo | null = null;
    for (const e of this.echos) {
      if (e.age < e.traversableJusqua || e.approche < 1.5 || e.distance < 3 || e.distance - 4.4 > e.approche * A.devant || Math.abs(e.gauche) > A.largeur) continue;
      if (!m || e.distance < m.distance) m = e;
    }
    return m;
  }

  /** Écho qui remonte derrière la voiture, s'il faut prévenir. */
  get menace(): Echo | null {
    const A = CONFIG.echos.alerte;
    let m: Echo | null = null;
    for (const e of this.echos) {
      if (e.age < e.traversableJusqua - 1 || e.distance > -2 || e.distance < -A.distance) continue;
      if (e.approche < .5 && e.distance < -A.proche) continue;
      if (!m || e.distance > m.distance) m = e;
    }
    return m;
  }
}
