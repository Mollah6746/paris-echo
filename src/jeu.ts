import { FogExp2, HemisphereLight, MeshStandardMaterial, Scene, type Mesh } from 'three';
import { CONFIG } from './config';
import { angle } from './coeur/maths';
import { piloter } from './conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule, type Commandes } from './conduite/vehicule';
import { Effets } from './effets/effets';
import { Tableau } from './interface/tableau';
import { creerCiel, creerReflets } from './monde/ciel';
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
  private readonly tableau = new Tableau();
  private cumul = 0;
  private avant = { x: 0, z: 0, cap: 0 };

  constructor(conteneur: HTMLElement) {
    this.rendu = new Rendu(conteneur, this.scene, this.vue.camera);
    const s = this.scene;
    s.fog = new FogExp2(CONFIG.palette.brume, CONFIG.ambiance.densiteBrume);
    s.environment = creerReflets(this.rendu.gl);
    this.decor = new Decor(this.piste, this.rendu.gl.capabilities.getMaxAnisotropy());
    // three.js n'applique envMapIntensity que si la texture est posée sur le matériau lui-même.
    for (const racine of [this.decor.groupe, this.voiture.groupe]) racine.traverse((o) => {
      const m = (o as Mesh).material;
      if (m instanceof MeshStandardMaterial) m.envMap = s.environment;
    });
    s.add(creerCiel(), new HemisphereLight(0x4a68c0, 0x0a0c18, 0.75), this.decor.groupe, this.voiture.groupe, this.effets.groupe);
    this.redimensionner();
    addEventListener('resize', () => this.redimensionner());
    this.replacer(this.piste.longueur - 8);
  }

  private redimensionner() { this.rendu.redimensionner(innerWidth, innerHeight); }

  replacer(distance = this.vehicule.repere.distance) {
    this.vehicule.placer(distance, 0);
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
    this.decor.mettreAJour(this.voiture.groupe.position);
    this.tableau.mettreAJour(v, dt);
  }

  dessiner(dt: number) { this.rendu.dessiner(dt); }

  /** Avance de s secondes à 60 images/s sans dessiner (captures reproductibles). */
  avancer(s: number) { for (let i = 0; i < s * 60; i++) this.mettreAJour(1 / 60); }
}
