import { Color, FogExp2, Group, HemisphereLight, Scene, type Object3D } from 'three';
import { CONFIG, type CleVoiture, type Qualite } from './config';
import { CONFORT, vibrer } from './coeur/confort';
import { amortir, angle, borner } from './coeur/maths';
import { PiloteDemo } from './conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule, type Commandes } from './conduite/vehicule';
import { Course } from './course/course';
import type { Echo } from './course/echo';
import { Defis, valeur, type Defi } from './course/defi';
import { Historique } from './course/historique';
import type { Partage } from './course/partage';
import { Records } from './course/records';
import { Releve } from './course/releve';
import { LignesAir } from './effets/air';
import { Effets } from './effets/effets';
import { Pluie } from './effets/pluie';
import { Cinema, DUREE_INTRO, INSTANT_NEONS, INSTANT_PHARES, allumage } from './cinema/cinema';
import { Replay } from './cinema/replay';
import { Affichage } from './interface/affichage';
import { Tableau } from './interface/tableau';
import { creerCiel, creerReflets } from './monde/ciel';
import { COMMUN, SOL, poser } from './monde/commun';
import { Garage } from './monde/garage';
import { Decor } from './monde/decor';
import { DETAIL } from './monde/semis';
import { CIRCUITS, Piste, SEINE, type DefinitionPiste } from './monde/piste';
import { CameraPoursuite } from './rendu/camera';
import { Rendu } from './rendu/rendu';
import { Son } from './son/son';
import { Echos } from './voiture/echos';
import type { ReglagesPhoto } from './rendu/rendu';
import { CLES, type Choix } from './voiture/choix';
import { modele } from './voiture/modeles';
import { Voiture, type Tenue } from './voiture/voiture';

/** La pluie tombe droit devant une caméra posée. */
const IMMOBILE = { vitesse: 0, trajectoire: 0 };
/** Ligne d'arrivée franchie : la voiture file droit pendant le court ralenti. */
const LANCEE: Commandes = { ...COMMANDES_NEUTRES, gaz: 1 };

/** Étapes du jeu, dans l'ordre. « resultats » : l'écran de fin, devant le replay qui tourne en boucle. */
export type Etape = 'titre' | 'garage' | 'intro' | 'decompte' | 'course' | 'arrivee' | 'replay' | 'resultats';

/** Course à conditions imposées : défi du jour, ou temps reçu par un lien. */
export interface Epreuve { circuit: DefinitionPiste; voiture: CleVoiture; defi?: Defi; rival?: Partage }

export class Jeu {
  readonly son = new Son();
  readonly historique: Historique;
  readonly defis: Defis;
  releve = new Releve();
  epreuve: Epreuve | null = null;
  /** Appelés à la fin de chaque mise à jour, au départ d'une course et devant les résultats. */
  onImage = () => {};
  onCourse = () => {};
  onResultats = () => {};
  /** Secousse à transmettre à la manette : durée (ms), moteur grave, moteur aigu. */
  onSecousse = (_ms: number, _fort: number, _faible: number) => {};
  etape: Etape = 'course';
  /** Temps réel passé dans l'étape. */
  tempsEtape = 0;
  private readonly cinema: Cinema;
  private readonly anisotropie: number;
  private replay: Replay | null = null;
  private tempsReplay = 0;
  private chiffre = 0;
  /** Temps restant du court décompte qui rend la main après une interruption. */
  private reprise = 0;
  /** Flou de vitesse de l'image ; nul quand la caméra est posée au bord de la piste. */
  private flou = 1;
  private gaz = false;
  /** Néons ravivés par une série de frôlements ; retombe vite. */
  private eclat = 0;
  piste!: Piste;
  vehicule!: Vehicule;
  voiture!: Voiture;
  private readonly voitures = new Map<CleVoiture, Voiture>();
  private readonly neon = new Color();
  private garage: Garage | null = null;
  /** Vrai si la voiture a changé depuis la dernière mise en place du circuit. */
  private voitureChangee = false;
  private readonly ciel: Group;
  records!: Records;
  course!: Course;
  /** Pilote automatique des essais ; absent de la version en ligne. */
  demo!: PiloteDemo;
  /** Circuits déjà construits : y revenir est immédiat. */
  private readonly decors = new Map<string, Decor>();
  private readonly echos = new Echos();
  private readonly air = new LignesAir();
  private affichage!: Affichage;
  /** Temps restant du court ralenti des frôlements, et vitesse actuelle du temps. */
  private ralenti = 0;
  private allure = 1;
  readonly scene = new Scene();
  readonly vue = new CameraPoursuite();
  readonly rendu: Rendu;
  /** Désactivée pour les captures posées. */
  cameraAuto = true;
  automatique = false;
  commandes: () => Commandes = () => COMMANDES_NEUTRES;
  private readonly effets = new Effets(0xffffff);
  private decor!: Decor;
  private readonly pluie: Pluie;
  private nitroAvant = false;
  private readonly tableau = new Tableau();
  private cumul = 0;
  private avant = { x: 0, z: 0, cap: 0 };

  /** `demonstration` : la voiture se conduit seule et les records ne sont pas gardés. */
  constructor(conteneur: HTMLElement, public qualite: Qualite, readonly choix: Choix, circuit: DefinitionPiste = CIRCUITS[0], private readonly demonstration = false) {
    this.automatique = demonstration;
    this.historique = new Historique(!demonstration);
    this.defis = new Defis(!demonstration);
    this.cinema = new Cinema(this.vue.camera, undefined!);
    this.rendu = new Rendu(conteneur, this.scene, this.vue.camera, qualite);
    const s = this.scene;
    s.fog = new FogExp2(CONFIG.palette.brume, CONFIG.ambiance.densiteBrume);
    s.environment = creerReflets(this.rendu.gl);
    this.anisotropie = Math.min(8, this.rendu.gl.capabilities.getMaxAnisotropy());
    this.pluie = new Pluie(CONFIG.qualites.haute.pluie);
    this.ciel = creerCiel(this.rendu.gl, this.anisotropie);
    this.equiper();
    this.appliquerQualite();
    s.add(this.ciel, new HemisphereLight(0x98a0cc, 0x2a2434, 1.0), this.voiture.groupe, this.effets.groupe, this.pluie.maillage, this.echos.groupe);
    this.redimensionner();
    addEventListener('resize', () => this.redimensionner());
    this.choisir(circuit);
  }

  /** Construit la voiture d'une clé une seule fois. */
  private fabriquer(c: CleVoiture) {
    let v = this.voitures.get(c);
    if (!v) { this.voitures.set(c, v = new Voiture(modele(c))); v.peindre(this.choix.tenues[c]); }
    return v;
  }

  /** Met la voiture choisie, dans sa tenue, à la place de la précédente. */
  private equiper() {
    const v = this.fabriquer(this.choix.voiture), neon = CONFIG.neons[this.choix.tenue.neon];
    v.peindre(this.choix.tenue);
    this.neon.setHex(neon.couleur);
    this.effets.neon = neon.couleur;
    document.documentElement.style.setProperty('--neon', `#${neon.texte.toString(16).padStart(6, '0')}`);
    if (v === this.voiture) return;
    this.voiture?.groupe.removeFromParent();
    this.voiture = v;
    v.groupe.add(this.air.maillage);
    this.voitureChangee = true;
    if (this.etape === 'garage') this.garage!.accueillir(v); else this.poserEnVille();
  }

  /** Rend à la voiture les reflets de la ville. */
  private poserEnVille() {
    this.voiture.environner(this.scene.environment);
    this.voiture.refletVisible = this.rendu.qualite.refletVoiture;
    this.voiture.faisceauVisible = true;
    this.scene.add(this.voiture.groupe);
    this.echos.prendreForme(this.voiture.modele);
  }

  /** Choix fait au garage : appliqué et gardé aussitôt. */
  personnaliser(voiture: CleVoiture, tenue: Partial<Tenue> = {}) {
    this.choix.prendre(voiture);
    this.choix.habiller(voiture, tenue);
    this.choix.ecrire();
    this.equiper();
  }

  entrerGarage() {
    this.garage ??= new Garage(this.rendu.gl, this.ciel);
    this.garage.leger = this.rendu.qualite.lampes < 3;
    this.rendu.scene = this.garage.scene;
    this.air.maillage.visible = false;
    this.passerA('garage');
    this.garage.entrer(this.voiture);
    // Les autres voitures se préparent pendant qu'on regarde la première
    for (const [i, c] of CLES.filter((x) => !this.voitures.has(x)).entries()) setTimeout(() => {
      const v = this.fabriquer(c);
      v.environner(this.garage!.reflets);
      v.faisceauVisible = v.refletVisible = false;
      // Puis une image de rodage, minuscule et cachée dans la voiture exposée : la carte graphique reçoit les géométries
      void this.rendu.preparer(v.groupe, this.garage!.scene).then(() => { if (this.etape === 'garage' && this.voiture !== v) this.garage!.roder(v); });
    }, 700 + i * 500);
  }

  sortirGarage() {
    this.rendu.scene = this.scene;
    this.scene.add(this.ciel);
    this.poserEnVille();
    this.reprendreVolant();
    this.passerA('titre');
    this.affichage.voiler();
  }

  /** Lance une épreuve : circuit et voiture imposés, sans toucher aux choix du joueur. */
  engager(e: Epreuve) {
    this.choix.imposee = e.voiture;
    this.equiper();
    if (this.piste.definition === e.circuit) this.reprendreVolant(); else this.choisir(e.circuit);
    this.epreuve = e;
    this.passerA('titre');
    this.onCourse();
    this.passerA('intro');
  }

  /** Quitte la course pour l'écran-titre, et rend sa voiture au joueur après une épreuve. */
  retournerAuTitre() {
    if (this.epreuve) {
      this.epreuve = this.choix.imposee = null;
      this.equiper();
      this.reprendreVolant();
    } else this.recommencer();
    this.passerA('titre');
  }

  private reprendreVolant() {
    this.vehicule = new Vehicule(this.piste, this.choix.profil);
    if (this.voitureChangee) this.prechauffer(); else this.recommencer();
  }

  tournerGarage(dx: number, dy: number) { this.garage?.tourner(dx, dy); }
  zoomerGarage(k: number) { this.garage?.zoomer(k); }

  /** Mode photo : le temps s'arrête, la caméra est libre. */
  ouvrirPhoto(r: ReglagesPhoto) {
    this.cameraAuto = false;
    this.echos.entiers = true;
    this.rendu.modePhoto(r, this.qualite);
    this.appliquerQualite();
  }
  fermerPhoto() {
    this.cameraAuto = true;
    this.echos.entiers = false;
    this.rendu.modePhoto(null, this.qualite);
    this.appliquerQualite();
  }

  /** Installe un circuit : le décor est construit au premier choix, puis gardé. */
  choisir(d: DefinitionPiste) {
    if (this.piste?.definition === d) return;
    let decor = this.decors.get(d.cle);
    if (!decor) this.decors.set(d.cle, decor = new Decor(new Piste(d), this.anisotropie));
    if (this.decor) this.scene.remove(this.decor.groupe);
    this.decor = decor;
    this.scene.add(decor.groupe);
    decor.activer();
    this.piste = this.cinema.piste = decor.piste;
    this.vehicule = new Vehicule(this.piste, this.choix.profil);
    this.vue.ajout = d.rapide ? CONFIG.camera.rapide : d.tour ? CONFIG.tour.camera : { champ: 0, hauteur: 0 };
    this.records = new Records(d.cle, !this.demonstration);
    this.course = new Course(this.piste, this.records);
    const prudent = this.demo?.prudent ?? false;
    if (__ESSAI__) { this.demo = new PiloteDemo(this.piste, this.course); this.demo.prudent = prudent; }
    this.affichage = new Affichage(this.course, this.records, this.piste);
    this.recommencer();
    this.prechauffer();
    if (!this.demonstration) this.passerA('titre');
  }

  /**
   * Dessine une fois tous les objets, même invisibles : programmes GPU et textures sont prêts
   * avant le départ. Sans cela, la première nitro ou la première fumée figeait l'image.
   */
  private prechauffer() {
    const caches: Object3D[] = [];
    this.voitureChangee = false;
    this.mettreAJour(1 / 60);
    this.scene.traverse((o) => { if (!o.visible) { caches.push(o); o.visible = true; } });
    this.echos.prechauffer();
    this.rendu.declencherOnde();
    this.rendu.dessiner(1 / 60, 1);
    this.rendu.gl.getContext().finish();
    this.rendu.avancer(9);
    for (const o of caches) o.visible = false;
    this.recommencer();
  }

  changerQualite(q: Qualite) { this.qualite = q; this.rendu.changerQualite(q); this.appliquerQualite(); }

  private appliquerQualite() {
    const q = this.rendu.qualite;
    this.pluie.nombre = q.pluie;
    this.pluie.finesse = this.rendu.finessePluie;
    this.voiture.refletVisible = this.echos.refletVisible = q.refletVoiture;
    COMMUN.nbLampes.value = q.lampes;
    if (this.garage) this.garage.leger = q.lampes < 3;
    DETAIL.portee = q.portee;
    DETAIL.loin = q.detail;
  }

  private redimensionner() { this.rendu.redimensionner(innerWidth, innerHeight); }

  replacer(distance = this.vehicule.repere.distance, ecart = 0) {
    this.vehicule.placer(distance, ecart);
    this.course.proteger();
    this.memoriser();
    this.vue.replacer(this.vehicule);
  }

  /** Change d'étape. L'habillage suit grâce à l'attribut data-etape de la page. */
  passerA(e: Etape) {
    const avant = this.etape;
    this.etape = e;
    this.tempsEtape = this.reprise = 0;
    this.chiffre = 0;
    document.body.dataset.etape = e;
    const lieu = this.piste.definition.accueil;
    if (e === 'titre' && lieu) this.replacer(lieu.distance);
    // Du titre à la course, la voiture rejoint son point de départ derrière le fondu au noir
    else if (avant === 'titre' && lieu) { this.course.commencer(this.vehicule); this.releve = new Releve(); this.memoriser(); this.vue.replacer(this.vehicule); }
    if (e === 'decompte') this.cinema.retenir();
    if (e === 'replay') {
      this.replay = new Replay(this.course.dernierTour!, this.course.echos, this.vehicule);
      this.lancerReplay();
    }
    if (e === 'resultats') { this.affichage.afficherFin(this.releve); this.onResultats(); } else this.affichage.fermerFin();
    if (e === 'intro' || e === 'replay' || e === 'garage' || (e === 'decompte' && avant === 'resultats')) this.affichage.voiler();
  }

  /** Téléphone remis en paysage : la course reprend là où elle en était, après un court décompte. */
  reprendreCourse() {
    if (this.etape === 'decompte') this.passerA('decompte');
    else if (this.etape === 'course') { this.reprise = CONFIG.cinema.reprise * 3; this.chiffre = 0; }
  }

  /** Décompte en cours : la direction inclinée règle son centre. */
  get enDecompte() { return this.etape === 'decompte' || this.reprise > 0; }

  private lancerReplay() {
    this.tempsReplay = 0;
    this.allure = 1;
    this.cinema.debutReplay();
    // Le dernier écho naît sur la ligne : on revoit sa naissance.
    const dernier = this.course.echos.at(-1);
    if (dernier) this.annoncerNaissance(dernier);
  }

  private annoncerNaissance(e: Echo) {
    const p = this.vehicule;
    this.echos.naitre(e);
    COMMUN.onde.value.set(p.x, p.z, 0, 1);
    COMMUN.ondeCouleur.value = new Color(e.couleur);
    this.decor.naitre(e.couleur);
  }

  /** Une touche ou un clic : lance le jeu, ou passe la scène en cours. `conduite` : c'est une touche de conduite. */
  continuer(conduite = false) {
    if (this.etape === 'titre') this.passerA('intro');
    else if (this.etape === 'intro') { if (this.tempsEtape > .4) this.passerA('decompte'); }
    else if (this.etape === 'arrivee') { if (!conduite && this.tempsEtape > .8) this.passerA('replay'); }
    // On conduit parfois encore quand le replay commence : un court délai évite de le passer sans le vouloir.
    else if (this.etape === 'replay' && this.tempsEtape > (conduite ? 1.5 : .5)) this.passerA('resultats');
  }

  /** Nouvelle course : compte à rebours, puis élan jusqu'à la ligne. */
  recommencer() {
    this.replay = null;
    this.voiture.phares = this.voiture.neons = this.flou = 1;
    this.course.commencer(this.vehicule);
    this.releve = new Releve();
    this.onCourse();
    this.cumul = this.ralenti = 0;
    this.allure = 1;
    COMMUN.onde.value.w = 0;
    this.decor.arrivee(false);
    this.memoriser();
    this.vue.replacer(this.vehicule);
    this.affichage.reinitialiser();
    this.passerA(this.demonstration ? 'course' : 'decompte');
  }

  private memoriser() { const v = this.vehicule; this.avant = { x: v.x, z: v.z, cap: v.cap }; }

  /** Avance la simulation à pas fixe, puis tout le visuel, interpolé entre deux pas. */
  mettreAJour(reel: number) {
    if (this.reprise > 0 && reel > 0) {
      const n = Math.ceil(this.reprise / CONFIG.cinema.reprise);
      if (n !== this.chiffre) { this.chiffre = n; this.affichage.decompte(n); this.son.bip(false); }
      if ((this.reprise -= reel) <= 0) { this.reprise = 0; this.affichage.decompte(0); this.son.bip(true); }
      this.affichage.mettreAJour(this.vehicule, reel);
      this.onImage();
      return;
    }
    this.avancerEtape(reel);
    if (this.etape === 'garage') {
      this.garage!.mettreAJour(reel, this.voiture, this.neon, this.vue.camera);
      COMMUN.temps.value = (COMMUN.temps.value + reel) % 3600;
      this.rendu.avancer(reel);
      this.son.mettreAJour(this.vehicule, { tunnel: 0, abrite: true, allure: 1, gaz: false, couches: 1, conduite: 0 });
      return;
    }
    // Ralentis (frôlements, arrivée, replay) : le chrono suit le temps du jeu, ils ne pénalisent donc pas.
    this.ralenti -= reel;
    const C = CONFIG.cinema, vise = this.etape === 'arrivee' ? C.ralentiArrivee : this.replay ? (this.replay.moment ? C.ralentiReplay : 1) : this.ralenti > 0 ? CONFIG.echos.frolement.ralenti : 1;
    this.allure = amortir(this.allure, vise, this.replay || this.etape === 'arrivee' ? 12 : this.ralenti > 0 ? 40 : 9, reel);
    if (this.allure > .995) this.allure = 1;
    const dt = reel * this.allure;
    const { pas, pasMaxParImage } = CONFIG.simulation, v = this.vehicule;
    const simule = this.etape === 'course' || this.etape === 'arrivee';
    this.cumul = simule ? Math.min(this.cumul + dt, pas * pasMaxParImage) : 0;
    if (this.replay) {
      if (this.replay.avancer(dt)) {
        this.lancerReplay();
        if (this.etape === 'replay') this.passerA('resultats');
      }
      this.gaz = v.accelLongitudinale > -2;
    } else if (!simule) this.gaz = this.etape === 'decompte' && this.commandes().gaz > 0;
    if (!simule) this.memoriser();
    let choc = 0, mur = 0;
    while (this.cumul >= pas) {
      this.cumul -= pas;
      this.memoriser();
      const c = __ESSAI__ && this.automatique ? this.demo.piloter(v) : this.course.phase === 'fin' ? LANCEE : this.commandes();
      this.gaz = c.gaz > 0;
      v.avancer(pas, c);
      this.course.avancer(pas, v);
      this.releve.avancer(pas, v, this.course);
      choc = Math.max(choc, v.choc);
      if (v.coteMur) mur = v.coteMur;
    }
    const t = this.cumul / pas, a = this.avant;
    const x = a.x + (v.x - a.x) * t, z = a.z + (v.z - a.z) * t;
    const cap = a.cap + angle(v.cap - a.cap) * t, sol = poser(x, z, cap);
    this.voiture.groupe.position.set(x, sol.y, z);
    this.voiture.groupe.rotation.set(sol.tangage, cap, sol.roulis);
    this.voiture.groupe.updateMatrixWorld();
    this.eclat = amortir(this.eclat, 0, 2.2, reel);
    if (this.etape === 'course') this.voiture.neons = 1 + this.eclat * .7;
    this.voiture.mettreAJour(v, dt);
    const reste = simule ? pas - this.cumul : 0;
    for (const e of this.course.evenements) {
      this.affichage.evenement(e);
      if (e.type === 'naissance') {
        this.annoncerNaissance(e.echo);
        this.rendu.declencherOnde();
        this.son.naissance();
      } else if (e.type === 'choc') {
        choc = Math.max(choc, 8 + e.perte * .6);
        this.effets.heurt(v, e.echo);
        vibrer(70);
        this.onSecousse(320, 1, .8);
      } else if (e.type === 'frolement') {
        // Plus la série est longue, plus l'effet est fort
        const rang = Math.min(e.serie, 4);
        this.ralenti = CONFIG.echos.frolement.dureeRalenti + .05 * (rang - 1);
        this.eclat = CONFORT.calme ? 0 : rang - 1;
        vibrer(15 + 8 * rang);
        this.onSecousse(130 + 30 * rang, .2 + .1 * rang, .5 + .12 * rang);
        if (rang > 1) { this.effets.serie(v, this.voiture, e.echo.couleur, rang); this.rendu.declencherOnde(.35 * rang); }
        if (rang > 2) { COMMUN.onde.value.set(x, z, 0, .3 * rang); COMMUN.ondeCouleur.value = new Color(e.echo.couleur); }
        this.son.frolement(-Math.sign(e.echo.gauche) || 1, e.serie);
      } else if (e.type === 'glissement') {
        this.effets.frotter(v, e.echo);
        this.son.frottement(-Math.sign(e.echo.gauche) || 1);
      } else if (e.type === 'elan') {
        this.rendu.declencherOnde(.5);
      } else if (e.type === 'fin') {
        this.son.arrivee();
        this.decor.arrivee(true);
        this.enregistrer();
        this.passerA('arrivee');
      }
    }
    this.course.evenements.length = 0;
    if (choc > 3) { this.son.choc(choc / 20); if (choc < 8) { vibrer(25); this.onSecousse(140, .5, .3); } }
    this.echos.mettreAJour(this.course.echos, this.voiture.groupe.matrixWorld, reste, dt);
    this.effets.echos(this.course.echos, this.echos.poses, dt);
    this.air.mettreAJour(v.aspiration, simule ? v.vitesse : 0, this.course.aspire?.couleur ?? null, dt);
    if (this.rendu.photo) this.air.maillage.visible = false;
    const o = COMMUN.onde.value;
    if (o.w > 0) { o.z += dt * 108; o.w = Math.max(0, 1 - o.z / 200); }
    this.effets.mettreAJour(v, this.voiture, dt, choc, mur);
    if (this.cameraAuto) this.cadrer(x, z, dt, choc);
    COMMUN.temps.value = (COMMUN.temps.value + dt) % 3600;
    this.vue.camera.updateMatrixWorld();
    const oeil = COMMUN.oeil.value.copy(this.vue.camera.position);
    oeil.y -= SOL.hauteur(oeil.x, oeil.z);
    COMMUN.abri.value = this.piste.tunnel(v.repere.distance);
    this.decor.animer(dt, reel, this.course.echos.length);
    this.decor.mettreAJour(this.voiture.groupe.position, this.vue.camera);
    this.voiture.eclairer(this.vue.camera.position);
    this.pluie.mettreAJour(this.vue.camera, this.flou ? v : IMMOBILE, dt);
    if (v.nitroActive && !this.nitroAvant && this.flou) this.rendu.declencherOnde();
    this.nitroAvant = v.nitroActive;
    this.rendu.avancer(dt);
    this.tableau.mettreAJour(v, reel);
    this.affichage.mettreAJour(v, reel);
    const e = this.etape;
    this.son.mettreAJour(v, {
      tunnel: COMMUN.abri.value,
      abrite: COMMUN.abri.value > .5 || !!this.piste.definition.quai && v.x < 46 && Math.abs(v.z - SEINE.pont) < SEINE.pontDemi,
      allure: this.allure, gaz: this.gaz, couches: 1 + this.course.echos.length,
      conduite: e === 'titre' ? 0 : e === 'intro' ? (this.tempsEtape > INSTANT_PHARES ? .7 : 0) : e === 'replay' ? .5 : e === 'resultats' ? .16 : 1,
    });
    this.onImage();
  }

  /** Course terminée : elle rejoint les statistiques, et le défi du jour s'il y en a un. */
  private enregistrer() {
    const d = this.epreuve?.defi, p = this.piste;
    this.historique.ajouter(this.releve.conclure(this.course, p.definition.cle, this.choix.voiture, p.longueur, d?.jour));
    const v = d && valeur(d, this.course, this.releve);
    if (d && v !== null && v !== undefined) this.defis.proposer(d, v);
  }

  /** Ce qui dépend du temps passé dans l'étape : lumières, compte à rebours, enchaînements. */
  private avancerEtape(reel: number) {
    const avant = this.tempsEtape, t = this.tempsEtape += reel, V = this.voiture, passe = (s: number) => avant < s && t >= s;
    if (this.etape === 'titre') { V.phares = 0; V.neons = 1; } else if (this.etape === 'intro') {
      V.neons = allumage(t - INSTANT_NEONS);
      V.phares = allumage(t - INSTANT_PHARES);
      if (passe(INSTANT_NEONS) || passe(INSTANT_PHARES)) this.son.allumage();
      if (t >= DUREE_INTRO) this.passerA('decompte');
    } else if (this.etape === 'decompte') {
      V.phares = V.neons = 1;
      const n = 3 - Math.floor(t / CONFIG.cinema.decompte);
      if (n === this.chiffre) return;
      this.chiffre = n;
      this.affichage.decompte(n);
      this.son.bip(n <= 0);
      if (n <= 0) this.passerA('course');
    } else if (this.etape === 'arrivee' && t >= CONFIG.cinema.arrivee) this.passerA('replay');
  }

  /** Choisit la caméra de l'étape. */
  private cadrer(x: number, z: number, dt: number, choc: number) {
    const auto = this.voiture.groupe, t = this.tempsEtape, e = this.etape;
    this.flou = 1;
    if (e === 'titre') this.cinema.accueil(auto, t);
    else if (e === 'intro') this.cinema.intro(auto, t);
    else if (e === 'arrivee') { this.flou = 0; this.cinema.arrivee(auto, t); }
    else if (this.replay) {
      this.tempsReplay += dt;
      this.flou = this.cinema.replay(auto, this.vehicule.repere.distance, this.vehicule.vitesse, this.tempsReplay, this.replay.momentProche, this.course.echos.map((k) => k.pose)) ? .6 : 0;
    } else {
      this.vue.mettreAJour(this.vehicule, x, z, dt, choc);
      if (e === 'decompte') this.cinema.fondre(t / CONFIG.cinema.fondu);
    }
  }

  dessiner(dt: number) { this.rendu.dessiner(dt, this.etape === 'garage' ? 0 : this.flou * (this.piste.definition.rapide ? CONFIG.camera.rapide.flou : 1) * (borner((this.vehicule.vitesse - 30) / 50, 0, 1) + (this.vehicule.nitroActive ? .5 : 0))); }
}
