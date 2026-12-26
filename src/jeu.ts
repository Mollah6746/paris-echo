import { Color, FogExp2, HemisphereLight, MeshStandardMaterial, Scene, type Mesh, type Object3D } from 'three';
import { CONFIG, type Qualite } from './config';
import { amortir, angle, borner } from './coeur/maths';
import { PiloteDemo } from './conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule, type Commandes } from './conduite/vehicule';
import { Course } from './course/course';
import { Records } from './course/records';
import { LignesAir } from './effets/air';
import { Effets } from './effets/effets';
import { Pluie } from './effets/pluie';
import { Affichage } from './interface/affichage';
import { Tableau } from './interface/tableau';
import { creerCiel, creerReflets } from './monde/ciel';
import { COMMUN } from './monde/commun';
import { Decor } from './monde/decor';
import { DETAIL } from './monde/semis';
import { PISTE_ESSAI, Piste } from './monde/piste';
import { CameraPoursuite } from './rendu/camera';
import { Rendu } from './rendu/rendu';
import { Echos } from './voiture/echos';
import { Voiture } from './voiture/voiture';

export class Jeu {
  readonly piste = new Piste(PISTE_ESSAI);
  readonly vehicule = new Vehicule(this.piste);
  readonly voiture = new Voiture();
  readonly records: Records;
  readonly course: Course;
  readonly demo: PiloteDemo;
  private readonly echos = new Echos();
  private readonly air = new LignesAir();
  private readonly affichage: Affichage;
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
  private readonly effets = new Effets(CONFIG.voiture.neon);
  private readonly decor: Decor;
  private readonly pluie: Pluie;
  private nitroAvant = false;
  private readonly tableau = new Tableau();
  private cumul = 0;
  private avant = { x: 0, z: 0, cap: 0 };

  /** `demonstration` : la voiture se conduit seule et les records ne sont pas gardés. */
  constructor(conteneur: HTMLElement, public qualite: Qualite, demonstration = false) {
    this.automatique = demonstration;
    this.records = new Records(this.piste.definition.nom, !demonstration);
    this.course = new Course(this.piste, this.records);
    this.demo = new PiloteDemo(this.piste, this.course);
    this.affichage = new Affichage(this.course, this.records, this.piste);
    this.rendu = new Rendu(conteneur, this.scene, this.vue.camera, qualite);
    const s = this.scene;
    s.fog = new FogExp2(CONFIG.palette.brume, CONFIG.ambiance.densiteBrume);
    s.environment = creerReflets(this.rendu.gl);
    const anisotropie = Math.min(8, this.rendu.gl.capabilities.getMaxAnisotropy());
    this.decor = new Decor(this.piste, anisotropie);
    this.pluie = new Pluie(CONFIG.qualites.haute.pluie);
    this.appliquerQualite();
    this.voiture.groupe.add(this.air.maillage);
    // three.js n'applique envMapIntensity que si la texture est posée sur le matériau lui-même.
    for (const racine of [this.decor.groupe, this.voiture.groupe]) racine.traverse((o) => {
      const m = (o as Mesh).material;
      if (m instanceof MeshStandardMaterial) m.envMap = s.environment;
    });
    s.add(creerCiel(this.rendu.gl, anisotropie), new HemisphereLight(0x98a0cc, 0x2a2434, 1.0), this.decor.groupe, this.voiture.groupe, this.effets.groupe, this.pluie.maillage, this.echos.groupe);
    this.redimensionner();
    addEventListener('resize', () => this.redimensionner());
    this.recommencer();
    this.prechauffer();
  }

  /**
   * Dessine une fois tous les objets, même invisibles : programmes GPU et textures sont prêts
   * avant le départ. Sans cela, la première nitro ou la première fumée figeait l'image.
   */
  private prechauffer() {
    const caches: Object3D[] = [];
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
    this.voiture.refletVisible = this.echos.refletVisible = q.refletVoiture;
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

  /** Nouvelle course, depuis l'élan. */
  recommencer() {
    this.course.commencer(this.vehicule);
    this.cumul = this.ralenti = 0;
    this.allure = 1;
    COMMUN.onde.value.w = 0;
    this.memoriser();
    this.vue.replacer(this.vehicule);
    this.affichage.reinitialiser();
  }

  private memoriser() { const v = this.vehicule; this.avant = { x: v.x, z: v.z, cap: v.cap }; }

  /** Avance la simulation à pas fixe, puis tout le visuel, interpolé entre deux pas. */
  mettreAJour(reel: number) {
    // Ralenti des frôlements : le chrono suit le temps du jeu, il ne pénalise donc pas.
    this.ralenti -= reel;
    this.allure = amortir(this.allure, this.ralenti > 0 ? CONFIG.echos.frolement.ralenti : 1, this.ralenti > 0 ? 40 : 9, reel);
    if (this.allure > .995) this.allure = 1;
    const dt = reel * this.allure;
    const { pas, pasMaxParImage } = CONFIG.simulation, v = this.vehicule;
    this.cumul = Math.min(this.cumul + dt, pas * pasMaxParImage);
    let choc = 0, mur = 0;
    while (this.cumul >= pas) {
      this.cumul -= pas;
      this.memoriser();
      v.avancer(pas, this.automatique || this.course.phase === 'fin' ? this.demo.piloter(v) : this.commandes());
      this.course.avancer(pas, v);
      choc = Math.max(choc, v.choc);
      if (v.coteMur) mur = v.coteMur;
    }
    const t = this.cumul / pas, a = this.avant;
    const x = a.x + (v.x - a.x) * t, z = a.z + (v.z - a.z) * t;
    this.voiture.groupe.position.set(x, 0, z);
    this.voiture.groupe.rotation.y = a.cap + angle(v.cap - a.cap) * t;
    this.voiture.groupe.updateMatrixWorld();
    this.voiture.mettreAJour(v, dt);
    const reste = pas - this.cumul;
    for (const e of this.course.evenements) {
      this.affichage.evenement(e);
      if (e.type === 'naissance') {
        this.echos.naitre(e.echo);
        this.rendu.declencherOnde();
        COMMUN.onde.value.set(x, z, 0, 1);
        COMMUN.ondeCouleur.value = new Color(e.echo.couleur);
      } else if (e.type === 'choc') {
        choc = Math.max(choc, 8 + e.perte * .6);
        this.effets.heurt(v, e.echo);
      } else if (e.type === 'frolement') this.ralenti = CONFIG.echos.frolement.dureeRalenti;
    }
    this.course.evenements.length = 0;
    this.echos.mettreAJour(this.course.echos, this.voiture.groupe.matrixWorld, reste, dt);
    this.effets.echos(this.course.echos, this.echos.poses, dt);
    this.air.mettreAJour(v.aspiration, v.vitesse, this.course.aspire?.couleur ?? null, dt);
    const o = COMMUN.onde.value;
    if (o.w > 0) { o.z += dt * 108; o.w = Math.max(0, 1 - o.z / 200); }
    this.effets.mettreAJour(v, this.voiture, dt, choc, mur);
    if (this.cameraAuto) this.vue.mettreAJour(v, x, z, dt, choc);
    COMMUN.temps.value = (COMMUN.temps.value + dt) % 3600;
    this.vue.camera.updateMatrixWorld();
    this.decor.mettreAJour(this.voiture.groupe.position, this.vue.camera);
    this.voiture.eclairer(this.vue.camera.position);
    this.pluie.mettreAJour(this.vue.camera, v, dt);
    if (v.nitroActive && !this.nitroAvant) this.rendu.declencherOnde();
    this.nitroAvant = v.nitroActive;
    this.rendu.avancer(dt);
    this.tableau.mettreAJour(v, reel);
    this.affichage.mettreAJour(v, reel);
  }

  dessiner(dt: number) { this.rendu.dessiner(dt, borner((this.vehicule.vitesse - 30) / 50, 0, 1) + (this.vehicule.nitroActive ? .5 : 0)); }

  /** Avance de s secondes à 60 images/s sans dessiner (captures reproductibles). */
  avancer(s: number) { for (let i = 0; i < s * 60; i++) this.mettreAJour(1 / 60); }
}
