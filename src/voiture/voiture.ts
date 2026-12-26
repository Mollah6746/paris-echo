import {
  BoxGeometry, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh,
  PlaneGeometry, Shape, TorusGeometry, Vector2, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { amortir, borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import { COMMUN } from '../monde/commun';
import { LAMPES_CAISSE, creerMateriaux, materiauReflet, type Materiaux } from './materiaux';
import { BULLE, NEZ, POUPE, ROUES, bande, fermer, filetPoupe, mailler, maillerPoupe, surfaceBas, surfaceBulle, surfaceDessus, surfaceFlanc } from './surface';

const boite = (l: number, h: number, p: number, x: number, y: number, z: number, rx = 0, rz = 0) =>
  new BoxGeometry(l, h, p).rotateX(rx).rotateZ(rz).translate(x, y, z);

const fusion = (liste: BufferGeometry[]) => {
  const g = mergeGeometries(liste.map((x) => {
    const y = x.index ? x.toNonIndexed() : x;
    y.deleteAttribute('uv');
    return y;
  }));
  if (!g) throw new Error('Fusion de géométries impossible');
  return g;
};

/** Profil d'aile extrudé sur la largeur, bouts relevés. */
function lame(largeur: number, corde: number, y: number, z: number, releve: number) {
  const g = new BoxGeometry(largeur, 0.036, corde, 24, 1, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = p.getZ(i) / corde + 0.5;
    const r = Math.abs(x / largeur) * 2;
    p.setY(i, p.getY(i) * (0.4 + 1.3 * t * (1.2 - t)) + (1 - t) * 0.05 + releve * r ** 4);
    p.setZ(i, p.getZ(i) - 0.13 * r * r);
  }
  g.translate(0, y, z);
  g.computeVertexNormals();
  return g;
}

function creerRoue(rayon: number, largeur: number, m: Materiaux, cote: number) {
  const roue = new Group();
  const r = rayon, l = largeur / 2;
  const profil = [[r * .70, -l * .9], [r * .80, -l], [r * .95, -l * .96], [r, -l * .72], [r, l * .72], [r * .95, l * .96], [r * .80, l], [r * .70, l * .9]];
  const pneu = new LatheGeometry(profil.map(([a, b]) => new Vector2(a, b)), 48).rotateZ(-Math.PI / 2);
  roue.add(new Mesh(fusion([pneu, new CylinderGeometry(r * .72, r * .72, largeur * .7, 40, 1, true).rotateZ(Math.PI / 2)]), m.gomme));

  // Jante à cinq branches doubles
  const pieces: BufferGeometry[] = [new TorusGeometry(r * .735, .013, 8, 48).rotateY(Math.PI / 2).translate(l * .88 * cote, 0, 0)];
  for (let i = 0; i < 5; i++) for (const d of [-1, 1]) {
    const f = new Shape();
    f.moveTo(d * .012, r * .12); f.lineTo(d * .034, r * .13);
    f.lineTo(d * .088, r * .74); f.lineTo(d * .052, r * .74); f.closePath();
    pieces.push(new ExtrudeGeometry(f, { depth: .022, bevelEnabled: true, bevelSize: .004, bevelThickness: .006, bevelSegments: 1 })
      .rotateZ((i / 5) * Math.PI * 2).rotateY(Math.PI / 2).translate(l * .62 * cote, 0, 0));
  }
  pieces.push(new CylinderGeometry(r * .17, r * .2, .05, 20).rotateZ(-Math.PI / 2 * cote).translate(l * .72 * cote, 0, 0));
  pieces.push(new CylinderGeometry(r * .56, r * .56, .025, 36).rotateZ(Math.PI / 2).translate(l * .25 * cote, 0, 0));
  roue.add(new Mesh(fusion(pieces), m.jante));

  // À haute vitesse, un disque translucide remplace la lecture des branches.
  const flou = new Mesh(new CircleGeometry(r * .72, 40).rotateY((Math.PI / 2) * cote).translate(l * .93 * cote, 0, 0),
    m.flouRoue);
  roue.add(flou);
  return { roue, flou };
}

export class Voiture {
  readonly groupe = new Group();
  readonly materiaux: Materiaux;
  /** Tout ce qui repose sur les suspensions. */
  private readonly suspendu = new Group();
  private readonly roues: { pivot: Group; roue: Group; flou: Mesh; avant: boolean; rayon: number }[] = [];
  private readonly flammes: Mesh[] = [];
  /** Image de la voiture dans la route mouillée. */
  private readonly reflet = new Group();
  private readonly refletSuspendu = new Group();
  private roulis = 0; private roulisV = 0;
  private tangage = 0; private tangageV = 0;
  private hauteur = 0; private hauteurV = 0;
  private braquage = 0;
  private forceFlamme = 0;
  private temps = 0;
  private driftPrecedent = 0;

  constructor(peinture: number = CONFIG.voiture.peinture, neon: number = CONFIG.voiture.neon) {
    const m = this.materiaux = creerMateriaux(peinture, neon);
    const c = this.suspendu;
    this.groupe.add(c);
    /** Les pièces d'une même matière sont fusionnées : un seul envoi à la carte graphique pour chacune. */
    const pieces = new Map<Material, BufferGeometry[]>();
    const poser = (g: BufferGeometry, mat: Material) => {
      const liste = pieces.get(mat);
      if (liste) liste.push(g); else pieces.set(mat, [g]);
    };

    // Caisse
    poser(mailler(surfaceBas, 1, NEZ, POUPE, 4, 110, false), m.caisse);
    poser(mailler(surfaceFlanc, 1, NEZ, POUPE, 14, 110, false), m.caisse);
    poser(mailler(surfaceDessus, 3, NEZ, POUPE, 24, 110, true), m.caisse);
    poser(fermer(NEZ, 0.1), m.carbone);
    poser(maillerPoupe(0, .185, 10), m.caisse);
    poser(maillerPoupe(.185, .35, 8), m.vitre);
    poser(maillerPoupe(.35, 1, 26), m.caisse);
    // Bulle vitrée, puis pavillon et montants peints
    poser(mailler(surfaceBulle, 3, BULLE.avant, BULLE.arriere, 18, 70, true), m.vitre);
    poser(mailler(surfaceBulle, 3, 0.0, -0.72, 12, 24, true, { uMin: 1.16, ecart: 0.007 }), m.toit);
    poser(mailler(surfaceBulle, 1.2, BULLE.avant, BULLE.arriere, 4, 70, false, { uMin: 0.9, ecart: 0.006 }), m.toit);

    // Pièces en carbone : plancher, lame avant, diffuseur, aileron, rétroviseurs
    const carbone: BufferGeometry[] = [
      boite(1.5, .05, 2.75, 0, .17, .5), boite(1.12, .05, 1.2, 0, .17, -1.2),
      new CylinderGeometry(1.55, 1.55, .022, 48, 1, false, -0.62, 1.24).translate(0, .125, .84),
      boite(.03, .10, 1.55, .90, .15, .03), boite(.03, .10, 1.55, -.90, .15, .03),
      boite(.014, .19, .085, .42, .965, -1.93, -.3), boite(.014, .19, .085, -.42, .965, -1.93, -.3),
      boite(1.16, .02, .74, 0, .245, -1.93, .27),
      boite(.022, .13, .66, .57, .225, -1.90, .27), boite(.022, .13, .66, -.57, .225, -1.90, .27),
      boite(1.10, .016, .10, 0, .245, -2.18),
    ];
    for (const x of [-.40, -.20, 0, .20, .40]) carbone.push(boite(.012, .10, .58, x, .215, -1.92, .27));
    for (const s of [1, -1]) {
      carbone.push(boite(.15, .018, .05, .83 * s, .86, .52, 0, .25 * s));
      carbone.push(boite(.17, .085, .10, .95 * s, .90, .50, 0, .06 * s));
    }
    poser(lame(1.60, .25, 1.06, -1.98, .015), m.toit);
    // Passages de roue
    for (const s of [1, -1]) for (const [z, r] of [[ROUES.zAvant, ROUES.rayonAvant], [ROUES.zArriere, ROUES.rayonArriere]])
      carbone.push(new CylinderGeometry(r + .02, r + .02, .20, 36, 1, true, -.25, Math.PI + .5).rotateZ(Math.PI / 2).translate(.74 * s, r, z));
    poser(fusion(carbone), m.carbone);

    // Signature lumineuse : double trait en écho à l'avant, bandeau continu à l'arrière
    const phares: BufferGeometry[] = [], neons: BufferGeometry[] = [], feux: BufferGeometry[] = [];
    for (const s of [1, -1]) {
      phares.push(bande(surfaceDessus, [[.35, 1.72], [.85, 2.02], [1.75, 2.17]], .030, s));
      phares.push(bande(surfaceDessus, [[.75, 1.70], [1.15, 1.90], [1.6, 1.99]], .013, s));
      phares.push(boite(.13, .02, .02, .50 * s, .255, 2.19, 0, .12 * s));
      neons.push(boite(.02, .014, 2.0, .885 * s, .105, .02));
      feux.push(bande(surfaceFlanc, [[.80, -2.0], [.78, -2.2]], .014, s));
      // Second trait, décalé : la signature « écho »
      feux.push(filetPoupe(.42 * s, .95 * s, .305, .009));
    }
    neons.push(boite(1.15, .014, .02, 0, .115, 2.02), boite(1.0, .012, .02, 0, .125, -1.72));
    feux.push(filetPoupe(-.97, .97, .235, .015));
    // Troisième feu, au ras du diffuseur
    feux.push(boite(.16, .012, .012, 0, .335, -2.21));
    poser(fusion(phares), m.phare);
    poser(fusion(neons), m.neon);
    poser(fusion(feux), m.feu);

    // Échappements et flammes de nitro
    const sorties: BufferGeometry[] = [];
    for (const s of [1, -1]) {
      sorties.push(new CylinderGeometry(.056, .050, .16, 28, 1, true).rotateX(Math.PI / 2).scale(1.55, 1, 1).translate(.34 * s, .425, -2.25));
      sorties.push(new TorusGeometry(.056, .009, 8, 32).scale(1.55, 1, 1).translate(.34 * s, .425, -2.33));
      poser(new CircleGeometry(.05, 24).rotateY(Math.PI).scale(1.55, 1, 1).translate(.34 * s, .425, -2.27), m.chaleur);
      const f = new Mesh(new CylinderGeometry(.012, .072, 1.25, 18, 8, true).translate(0, .625, 0).rotateX(-Math.PI / 2), m.flamme);
      f.position.set(.34 * s, .425, -2.31);
      f.visible = false;
      c.add(f);
      this.flammes.push(f);
    }
    poser(fusion(sorties), m.jante);

    // Phares : deux cônes pour la brume ; la tache au sol est dessinée par la route
    const cones = new Mesh(mergeGeometries([1, -1].map((s) => new CylinderGeometry(1.7, .06, 11, 28, 1, true).translate(0, 5.5, 0).rotateX(Math.PI / 2 + .035).rotateY(.035 * s).translate(.66 * s, .50, 1.98)))!, m.faisceau);
    cones.renderOrder = 5;
    c.add(cones);

    for (const [mat, liste] of pieces) c.add(new Mesh(fusion(liste), mat));

    // Roues
    for (const avant of [true, false]) for (const s of [1, -1]) {
      const rayon = avant ? ROUES.rayonAvant : ROUES.rayonArriere;
      const { roue, flou } = creerRoue(rayon, avant ? .27 : .40, m, s);
      const pivot = new Group();
      pivot.position.set((avant ? ROUES.xAvant : ROUES.xArriere) * s, rayon, avant ? ROUES.zAvant : ROUES.zArriere);
      pivot.add(roue);
      this.groupe.add(pivot);
      this.roues.push({ pivot, roue, flou, avant, rayon });
    }

    const halo = new Mesh(new PlaneGeometry(5.2, 7.8).rotateX(0), m.halo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = .02;
    halo.renderOrder = 2;
    this.groupe.add(halo);
    m.carbone.side = DoubleSide;

    // Reflet au sol : géométries partagées, matériaux simplifiés
    const copies = new Map<Material, Material>([
      [m.caisse, materiauReflet(peinture, 0)], [m.toit, materiauReflet(peinture, 0)], [m.vitre, materiauReflet(0x10141f, 0)],
    ]);
    for (const o of c.children) {
      const copie = o instanceof Mesh && copies.get(o.material as Material);
      if (!copie) continue;
      const r = new Mesh((o as Mesh).geometry, copie);
      r.renderOrder = 1;
      this.refletSuspendu.add(r);
    }
    this.reflet.scale.y = -1.12;
    this.reflet.add(this.refletSuspendu);
    this.groupe.add(this.reflet);
  }

  /** Éclairage de l'introduction : 0 éteint, 1 normal ; un peu plus pendant l'allumage. */
  phares = 1;
  neons = 1;
  private readonly phareBase = new Color(CONFIG.palette.phare).multiplyScalar(5);
  private readonly neonBase = new Color(CONFIG.voiture.neon).multiplyScalar(3);

  set refletVisible(oui: boolean) { this.reflet.visible = oui; }

  /** Adapte les reflets à l'orientation de la voiture et aux lampadaires voisins. */
  eclairer(camera: Vector3) {
    const cap = this.groupe.rotation.y, v = this.local;
    for (const m of [this.materiaux.caisse, this.materiaux.toit, this.materiaux.vitre, this.materiaux.jante, this.materiaux.carbone]) m.envMapRotation.y = cap;
    this.groupe.worldToLocal(LAMPES_CAISSE.cameraCaisse.value.copy(camera));
    LAMPES_CAISSE.lampesCaisse.value.forEach((l, i) => {
      const s = COMMUN.lampes.value[i];
      this.groupe.worldToLocal(v.set(s.x, s.y + this.groupe.position.y, s.z));
      l.set(v.x, v.y, v.z, s.w);
    });
    COMMUN.auto.value.set(this.groupe.position.x, this.phares, this.groupe.position.z);
    COMMUN.autoCap.value.set(Math.sin(cap), Math.cos(cap));
  }
  private readonly local = new Vector3();

  /** Position d'une roue dans le monde, au sol. */
  positionRoue(arriere: boolean, cote: number, cible: Vector3) {
    cible.set((arriere ? ROUES.xArriere : ROUES.xAvant) * cote, 0.03, arriere ? ROUES.zArriere : ROUES.zAvant);
    return this.groupe.localToWorld(cible);
  }

  mettreAJour(v: Vehicule, dt: number) {
    const K = CONFIG.carrosserie;
    this.temps += dt;

    // Suspension : trois ressorts (roulis, tangage, hauteur) excités par les accélérations.
    const roulisVise = borner(v.accelLaterale * K.roulis, -K.roulisMax, K.roulisMax);
    const tangageVise = borner(-v.accelLongitudinale * K.tangage, -K.tangageMax, K.tangageMax);
    if (v.drift && v.drift !== this.driftPrecedent) { this.hauteurV += 0.42; this.roulisV += v.drift * 0.35; }
    this.driftPrecedent = v.drift;
    if (v.choc > 3) { this.hauteurV += Math.min(v.choc * 0.04, 0.6); this.roulisV -= v.coteMur * Math.min(v.choc * 0.06, 1); }
    const grain = Math.sin(this.temps * 47) * Math.sin(this.temps * 31) * v.vitesse * 0.00005;
    const pas = Math.min(dt, 1 / 60);
    this.roulisV += (K.raideur * (roulisVise - this.roulis) - K.amorti * this.roulisV) * pas;
    this.tangageV += (K.raideur * (tangageVise - this.tangage) - K.amorti * this.tangageV) * pas;
    this.hauteurV += (K.raideur * 1.6 * -this.hauteur - K.amorti * this.hauteurV) * pas;
    this.roulis += this.roulisV * pas;
    this.tangage += this.tangageV * pas;
    this.hauteur += this.hauteurV * pas;
    this.suspendu.rotation.set(this.tangage, 0, this.roulis);
    this.suspendu.position.y = this.hauteur + grain - 0.02;
    this.refletSuspendu.rotation.copy(this.suspendu.rotation);
    this.refletSuspendu.position.y = this.suspendu.position.y;

    // Roues : en drift elles contre-braquent pour pointer vers la trajectoire.
    const vise = borner(v.direction * 0.42 - v.glisse * 0.95, -K.braquageRoues, K.braquageRoues);
    this.braquage = amortir(this.braquage, vise, 16, dt);
    const flou = borner((Math.abs(v.vitesse) - 16) / 30, 0, 0.55);
    for (const r of this.roues) {
      if (r.avant) r.pivot.rotation.y = this.braquage;
      const patinage = !r.avant && (v.drift || v.nitroActive) ? K.patinageArriere : 1;
      r.roue.rotation.x += (v.vitesse / r.rayon) * patinage * dt;
      r.flou.visible = flou > 0;
    }
    this.materiaux.flouRoue.opacity = flou;

    // Feux de freinage, néons et flammes
    const m = this.materiaux;
    m.feu.color.set(CONFIG.palette.feuArriere).multiplyScalar(.12 + (v.frein > 0 ? 8.9 : 3.3) * this.neons);
    COMMUN.poupe.value.set((v.frein > 0 ? 2.6 : 1) * this.neons, this.forceFlamme);
    m.phare.color.copy(this.phareBase).multiplyScalar(.02 + .98 * this.phares);
    m.neon.color.copy(this.neonBase).multiplyScalar(.02 + .98 * this.neons);
    m.faisceau.uniforms.force.value = this.phares;
    m.chaleur.color.setHex(0xff5a1a).multiplyScalar(.10 + 1.6 * this.forceFlamme);
    m.halo.uniforms.force.value = this.neons * (1 + 0.35 * Math.abs(v.glisse) + (v.nitroActive ? 0.5 : 0));
    this.forceFlamme = amortir(this.forceFlamme, v.nitroActive ? 1 : v.relance > 0 ? 0.45 : 0, v.nitroActive ? 22 : 12, dt);
    m.flamme.uniforms.force.value = this.forceFlamme;
    m.flamme.uniforms.temps.value = this.temps;
    for (const f of this.flammes) f.visible = this.forceFlamme > 0.03;
  }
}
