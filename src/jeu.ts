import { FogExp2, HemisphereLight, MeshStandardMaterial, Scene, type Mesh, type Object3D } from 'three';
import { CONFIG, type Qualite } from './config';
import { angle, borner } from './coeur/maths';
import { piloter } from './conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule, type Commandes } from './conduite/vehicule';
import { Effets } from './effets/effets';
import { Pluie } from './effets/pluie';
import { Tableau } from './interface/tableau';
import { creerCiel, creerReflets } from './monde/ciel';
import { COMMUN } from './monde/commun';
import { Decor } from './monde/decor';
import { PISTE_ESSAI, Piste } from './monde/piste';
import { CameraPoursuite } from './rendu/camera';
import { Rendu } from './rendu/rendu';
import { Voiture } from './voiture/voiture';

export class Jeu {
  readonly piste = new Piste(PISTE_ESSAI);
  readonly vehicule = new Vehicule(this.piste);
  readonly voiture = new Voiture();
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

  constructor(conteneur: HTMLElement, qualite: Qualite) {
    this.rendu = new Rendu(conteneur, this.scene, this.vue.camera, qualite);
    const s = this.scene;
    s.fog = new FogExp2(CONFIG.palette.brume, CONFIG.ambiance.densiteBrume);
    s.environment = creerReflets(this.rendu.gl);
    const anisotropie = Math.min(8, this.rendu.gl.capabilities.getMaxAnisotropy());
    this.decor = new Decor(this.piste, anisotropie);
    this.pluie = new Pluie(this.rendu.qualite.pluie);
    this.voiture.refletVisible = this.rendu.qualite.refletVoiture;
    // three.js n'applique envMapIntensity que si la texture est posée sur le matériau lui-même.
    for (const racine of [this.decor.groupe, this.voiture.groupe]) racine.traverse((o) => {
      const m = (o as Mesh).material;
      if (m instanceof MeshStandardMaterial) m.envMap = s.environment;
    });
    s.add(creerCiel(this.rendu.gl, anisotropie), new HemisphereLight(0x98a0cc, 0x2a2434, 1.0), this.decor.groupe, this.voiture.groupe, this.effets.groupe, this.pluie.maillage);
    this.redimensionner();
    addEventListener('resize', () => this.redimensionner());
    this.replacer(this.piste.longueur - 8);
    this.prechauffer();
  }

  /**
   * Dessine une fois tous les objets, même invisibles : programmes GPU et textures sont prêts
   * avant le départ. Sans cela, la première nitro ou la première fumée figeait l'image.
   */
  private prechauffer() {
    const caches: Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) { caches.push(o); o.visible = true; } });
    this.mettreAJour(1 / 60);
    this.rendu.declencherOnde();
    this.rendu.dessiner(1 / 60, 1);
    this.rendu.gl.getContext().finish();
    this.rendu.avancer(9);
    for (const o of caches) o.visible = false;
    this.replacer(this.piste.longueur - 8);
  }

  private redimensionner() { this.rendu.redimensionner(innerWidth, innerHeight); }

  replacer(distance = this.vehicule.repere.distance, ecart = 0) {
    this.vehicule.placer(distance, ecart);
    this.memoriser();
    this.vue.replacer(this.vehicule);
  }

  private memoriser() { const v = this.vehicule; this.avant = { x: v.x, z: v.z, cap: v.cap }; }

  /** Avance la simulation à pas fixe, puis tout le visuel, interpolé entre deux pas. */
  mettreAJour(dt: number) {
    const { pas, pasMaxParImage } = CONFIG.simulation, v = this.vehicule;
    this.cumul = Math.min(this.cumul + dt, pas * pasMaxParImage);
    let choc = 0, mur = 0;
    while (this.cumul >= pas) {
      this.cumul -= pas;
      this.memoriser();
      v.avancer(pas, this.automatique ? piloter(v, this.piste) : this.commandes());
      choc = Math.max(choc, v.choc);
      if (v.coteMur) mur = v.coteMur;
    }
    const t = this.cumul / pas, a = this.avant;
    const x = a.x + (v.x - a.x) * t, z = a.z + (v.z - a.z) * t;
    this.voiture.groupe.position.set(x, 0, z);
    this.voiture.groupe.rotation.y = a.cap + angle(v.cap - a.cap) * t;
    this.voiture.groupe.updateMatrixWorld();
    this.voiture.mettreAJour(v, dt);
    this.effets.mettreAJour(v, this.voiture, dt, choc, mur);
    if (this.cameraAuto) this.vue.mettreAJour(v, x, z, dt, choc);
    COMMUN.temps.value = (COMMUN.temps.value + dt) % 3600;
    this.decor.mettreAJour(this.voiture.groupe.position);
    this.voiture.eclairer(this.vue.camera.position);
    this.pluie.mettreAJour(this.vue.camera, v, dt);
    if (v.nitroActive && !this.nitroAvant) this.rendu.declencherOnde();
    this.nitroAvant = v.nitroActive;
    this.rendu.avancer(dt);
    this.tableau.mettreAJour(v, dt);
  }

  dessiner(dt: number) { this.rendu.dessiner(dt, borner((this.vehicule.vitesse - 30) / 50, 0, 1) + (this.vehicule.nitroActive ? .5 : 0)); }

  /** Avance de s secondes à 60 images/s sans dessiner (captures reproductibles). */
  avancer(s: number) { for (let i = 0; i < s * 60; i++) this.mettreAJour(1 / 60); }
}
