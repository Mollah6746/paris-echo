import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh,
  MeshBasicMaterial, PlaneGeometry, Shape, SpotLight, TorusGeometry, Vector2, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { amortir, borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import { creerMateriaux, type Materiaux } from './materiaux';
import { BULLE, NEZ, POUPE, ROUES, bande, fermer, mailler, surfaceBas, surfaceBulle, surfaceDessus, surfaceFlanc } from './surface';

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
  roue.add(new Mesh(pneu, m.gomme));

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
  const jante = new Mesh(fusion(pieces), m.jante);
  roue.add(jante);
  roue.add(new Mesh(new CylinderGeometry(r * .72, r * .72, largeur * .7, 40, 1, true).rotateZ(Math.PI / 2), m.carbone));

  // À haute vitesse, un disque translucide remplace la lecture des branches.
  const flou = new Mesh(new CircleGeometry(r * .72, 40).rotateY((Math.PI / 2) * cote).translate(l * .93 * cote, 0, 0),
    new MeshBasicMaterial({ color: 0x1a2030, transparent: true, opacity: 0, depthWrite: false }));
  roue.add(flou);
  const disque = new Mesh(new CylinderGeometry(r * .56, r * .56, .025, 36).rotateZ(Math.PI / 2).translate(l * .25 * cote, 0, 0), m.disque);
  return { roue, flou, disque };
}

export class Voiture {
  readonly groupe = new Group();
  readonly materiaux: Materiaux;
  /** Tout ce qui repose sur les suspensions. */
  private readonly suspendu = new Group();
  private readonly roues: { pivot: Group; roue: Group; flou: Mesh; avant: boolean; rayon: number }[] = [];
  private readonly flammes: Mesh[] = [];
  private readonly projecteur = new SpotLight(CONFIG.palette.phare, 150, 80, 0.42, 0.9, 1.35);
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
    const poser = (g: BufferGeometry, mat: Material, parent: Group = c) => {
      const x = new Mesh(g, mat);
      parent.add(x);
      return x;
    };

    // Caisse
    poser(mailler(surfaceBas, 1, NEZ, POUPE, 4, 110, false), m.caisse);
    poser(mailler(surfaceFlanc, 1, NEZ, POUPE, 8, 110, false), m.caisse);
    poser(mailler(surfaceDessus, 3, NEZ, POUPE, 24, 110, true), m.caisse);
    poser(fermer(NEZ, 0.1), m.carbone);
    poser(fermer(POUPE, 0.05), m.caisse);
    // Bulle vitrée, puis pavillon et montants peints
    poser(mailler(surfaceBulle, 3, BULLE.avant, BULLE.arriere, 18, 70, true), m.vitre);
    poser(mailler(surfaceBulle, 3, 0.0, -0.72, 12, 24, true, { uMin: 1.16, ecart: 0.007 }), m.toit);
    poser(mailler(surfaceBulle, 1.2, BULLE.avant, BULLE.arriere, 4, 70, false, { uMin: 0.9, ecart: 0.006 }), m.toit);

    // Pièces en carbone : plancher, lame avant, diffuseur, aileron, rétroviseurs
    const carbone: BufferGeometry[] = [
      boite(1.5, .05, 3.9, 0, .17, 0),
      new CylinderGeometry(1.55, 1.55, .022, 48, 1, false, -0.62, 1.24).translate(0, .125, .84),
      boite(.03, .10, 1.55, .90, .15, .03), boite(.03, .10, 1.55, -.90, .15, .03),
      boite(.018, .19, .13, .42, .965, -1.93, -.3), boite(.018, .19, .13, -.42, .965, -1.93, -.3),
      boite(.014, .085, .25, .80, 1.075, -2.09), boite(.014, .085, .25, -.80, 1.075, -2.09),
      boite(1.46, .02, .44, 0, .235, -2.0, .32),
    ];
    for (const x of [-.6, -.36, -.12, .12, .36, .6]) carbone.push(boite(.014, .10, .40, x, .20, -1.99, .32));
    for (const s of [1, -1]) {
      carbone.push(boite(.15, .018, .05, .83 * s, .86, .52, 0, .25 * s));
      carbone.push(boite(.17, .085, .10, .95 * s, .90, .50, 0, .06 * s));
    }
    poser(lame(1.60, .25, 1.06, -1.98, .015), m.toit);
    // Passages de roue
    for (const s of [1, -1]) for (const [z, r] of [[ROUES.zAvant, ROUES.rayonAvant], [ROUES.zArriere, ROUES.rayonArriere]])
      carbone.push(new CylinderGeometry(r + .035, r + .035, .32, 36, 1, true, -.25, Math.PI + .5).rotateZ(Math.PI / 2).translate(.67 * s, r, z));
    poser(fusion(carbone), m.carbone);

    // Signature lumineuse : double trait en écho à l'avant, bandeau continu à l'arrière
    const phares: BufferGeometry[] = [], neons: BufferGeometry[] = [], feux: BufferGeometry[] = [];
    for (const s of [1, -1]) {
      phares.push(bande(surfaceDessus, [[.35, 1.72], [.85, 2.02], [1.75, 2.17]], .030, s));
      phares.push(bande(surfaceDessus, [[.75, 1.70], [1.15, 1.90], [1.6, 1.99]], .013, s));
      phares.push(boite(.13, .02, .02, .50 * s, .255, 2.19, 0, .12 * s));
      neons.push(boite(.02, .014, 2.0, .885 * s, .105, .02));
      feux.push(bande(surfaceFlanc, [[.86, -1.86], [.84, -2.2]], .026, s));
      feux.push(boite(.09, .012, .012, .30 * s, .515, -2.215));
    }
    neons.push(boite(1.15, .014, .02, 0, .115, 2.02), boite(1.1, .014, .02, 0, .13, -2.02));
    const bandeau = new BoxGeometry(1.70, .034, .02, 40, 1, 1);
    const pb = bandeau.attributes.position;
    for (let i = 0; i < pb.count; i++) {
      const r = (pb.getX(i) / .95) ** 2;
      pb.setZ(i, pb.getZ(i) + .16 * r);
      pb.setY(i, pb.getY(i) - .05 * r);
    }
    feux.push(bandeau.translate(0, .765, -2.225));
    poser(fusion(phares), m.phare);
    poser(fusion(neons), m.neon);
    poser(fusion(feux), m.feu);

    // Échappements et flammes de nitro
    const sorties: BufferGeometry[] = [];
    for (const s of [1, -1]) {
      sorties.push(new CylinderGeometry(.062, .055, .16, 24, 1, true).rotateX(Math.PI / 2).translate(.17 * s, .40, -2.2));
      sorties.push(new TorusGeometry(.062, .008, 8, 24).translate(.17 * s, .40, -2.28));
      const f = new Mesh(new CylinderGeometry(.012, .062, 1.1, 18, 8, true).translate(0, .55, 0).rotateX(-Math.PI / 2), m.flamme);
      f.position.set(.17 * s, .40, -2.26);
      f.visible = false;
      c.add(f);
      this.flammes.push(f);
    }
    poser(fusion(sorties), m.jante);

    // Phares : un vrai projecteur pour la route, deux cônes pour la brume
    this.projecteur.position.set(0, .62, 1.9);
    this.projecteur.target.position.set(0, -.1, 26);
    c.add(this.projecteur, this.projecteur.target);
    for (const s of [1, -1]) {
      const cone = new Mesh(new CylinderGeometry(1.7, .06, 11, 28, 1, true).translate(0, 5.5, 0).rotateX(Math.PI / 2 + .035), m.faisceau);
      cone.position.set(.66 * s, .50, 1.98);
      cone.rotation.y = .035 * s;
      cone.renderOrder = 5;
      c.add(cone);
    }

    // Roues
    for (const avant of [true, false]) for (const s of [1, -1]) {
      const rayon = avant ? ROUES.rayonAvant : ROUES.rayonArriere;
      const { roue, flou, disque } = creerRoue(rayon, avant ? .25 : .30, m, s);
      const pivot = new Group();
      pivot.position.set((avant ? ROUES.xAvant : ROUES.xArriere) * s, rayon, avant ? ROUES.zAvant : ROUES.zArriere);
      pivot.add(roue, disque);
      this.groupe.add(pivot);
      this.roues.push({ pivot, roue, flou, avant, rayon });
    }

    const halo = new Mesh(new PlaneGeometry(5.2, 7.8).rotateX(0), m.halo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = .02;
    halo.renderOrder = 2;
    this.groupe.add(halo);
    m.carbone.side = DoubleSide;
  }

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

    // Roues : en drift elles contre-braquent pour pointer vers la trajectoire.
    const vise = borner(v.direction * 0.42 - v.glisse * 0.95, -K.braquageRoues, K.braquageRoues);
    this.braquage = amortir(this.braquage, vise, 16, dt);
    const flou = borner((Math.abs(v.vitesse) - 16) / 30, 0, 0.55);
    for (const r of this.roues) {
      if (r.avant) r.pivot.rotation.y = this.braquage;
      const patinage = !r.avant && (v.drift || v.nitroActive) ? K.patinageArriere : 1;
      r.roue.rotation.x += (v.vitesse / r.rayon) * patinage * dt;
      (r.flou.material as MeshBasicMaterial).opacity = flou;
    }

    // Feux de freinage, néons et flammes
    const m = this.materiaux;
    m.feu.color.set(CONFIG.palette.feuArriere).multiplyScalar(v.frein > 0 ? 7 : 2.2);
    m.halo.uniforms.force.value = 1 + 0.35 * Math.abs(v.glisse) + (v.nitroActive ? 0.5 : 0);
    this.forceFlamme = amortir(this.forceFlamme, v.nitroActive ? 1 : v.relance > 0 ? 0.45 : 0, v.nitroActive ? 22 : 12, dt);
    m.flamme.uniforms.force.value = this.forceFlamme;
    m.flamme.uniforms.temps.value = this.temps;
    for (const f of this.flammes) f.visible = this.forceFlamme > 0.03;
  }
}
