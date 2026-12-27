import {
  BufferGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial,
  PlaneGeometry, Shape, TorusGeometry, Vector2, Vector3, type Material, type ShaderMaterial, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { amortir, borner } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import { COMMUN } from '../monde/commun';
import { LAMPES_CAISSE, creerMateriaux, materiauReflet, type Materiaux } from './materiaux';
import type { Modele } from './modeles';
import { mailler } from './surface';

/** Choix faits au garage, tous désignés par leur clé dans la configuration. */
export interface Tenue { peinture: keyof typeof CONFIG.peintures; finition: keyof typeof CONFIG.finitions; neon: keyof typeof CONFIG.neons }

const fusion = (liste: BufferGeometry[]) => {
  const g = mergeGeometries(liste.map((x) => {
    const y = x.index ? x.toNonIndexed() : x;
    y.deleteAttribute('uv');
    return y;
  }));
  if (!g) throw new Error('Fusion de géométries impossible');
  return g;
};

function creerRoue(rayon: number, largeur: number, m: Materiaux, cote: number, style: Modele['jante']) {
  const roue = new Group();
  const r = rayon, l = largeur / 2;
  const profil = [[r * .70, -l * .9], [r * .80, -l], [r * .95, -l * .96], [r, -l * .72], [r, l * .72], [r * .95, l * .96], [r * .80, l], [r * .70, l * .9]];
  const pneu = new LatheGeometry(profil.map(([a, b]) => new Vector2(a, b)), 48).rotateZ(-Math.PI / 2);
  roue.add(new Mesh(fusion([pneu, new CylinderGeometry(r * .72, r * .72, largeur * .7, 40, 1, true).rotateZ(Math.PI / 2)]), m.gomme));

  const pieces: BufferGeometry[] = [new TorusGeometry(r * .735, .013, 8, 48).rotateY(Math.PI / 2).translate(l * .88 * cote, 0, 0)];
  /** Une branche dessinée debout, répétée autour du moyeu. */
  const branche = (f: Shape, tour: number) => pieces.push(new ExtrudeGeometry(f, { depth: .022, bevelEnabled: true, bevelSize: .004, bevelThickness: .006, bevelSegments: 1 })
      .rotateZ(tour * Math.PI * 2).rotateY(Math.PI / 2).translate(l * .62 * cote, 0, 0));
  const trace = (pts: number[][]) => { const f = new Shape(); pts.forEach(([x, y], i) => (i ? f.lineTo(x, y) : f.moveTo(x, y))); f.closePath(); return f; };
  if (style === 'branches') for (let i = 0; i < 5; i++) for (const d of [-1, 1]) branche(trace([[d * .012, r * .12], [d * .034, r * .13], [d * .088, r * .74], [d * .052, r * .74]]), i / 5);
  // Turbine presque pleine, pour l'écoulement de l'air
  else if (style === 'disque') for (let i = 0; i < 9; i++) branche(trace([[-.030, r * .14], [.026, r * .14], [.108, r * .72], [-.030, r * .74]]), i / 9);
  // Six rayons massifs
  else for (let i = 0; i < 6; i++) branche(trace([[-.036, r * .12], [.036, r * .12], [.050, r * .60], [.082, r * .74], [-.082, r * .74], [-.050, r * .60]]), i / 6);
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

  constructor(readonly modele: Modele) {
    const M = modele, F = M.forme, R = F.roues, m = this.materiaux = creerMateriaux(M);
    const c = this.suspendu;
    this.groupe.rotation.order = 'YXZ';
    this.groupe.add(c);
    /** Les pièces d'une même matière sont fusionnées : un seul envoi à la carte graphique pour chacune. */
    const pieces = new Map<Material, BufferGeometry[]>();
    const poser = (g: BufferGeometry, mat: Material) => {
      const liste = pieces.get(mat);
      if (liste) liste.push(g); else pieces.set(mat, [g]);
    };

    // Caisse
    const { nez, poupe, bulle } = F, [b0, b1] = M.bandeau;
    poser(mailler(F.surfaceBas, 1, nez, poupe, 4, 110, false), m.caisse);
    poser(mailler(F.surfaceFlanc, 1, nez, poupe, 14, 110, false), m.caisse);
    poser(mailler(F.surfaceDessus, 3, nez, poupe, 24, 110, true), m.caisse);
    poser(F.fermer(nez, 0.1), m.carbone);
    poser(F.maillerPoupe(0, b0, 10), m.caisse);
    poser(F.maillerPoupe(b0, b1, 8), m.vitre);
    poser(F.maillerPoupe(b1, 1, 26), m.caisse);
    // Bulle vitrée, puis pavillon et montants peints
    poser(mailler(F.surfaceBulle, 3, bulle.avant, bulle.arriere, 18, 70, true), m.vitre);
    if (M.toit) poser(mailler(F.surfaceBulle, 3, M.toit[0], M.toit[1], 12, 24, true, { uMin: 1.16, ecart: 0.007 }), m.toit);
    poser(mailler(F.surfaceBulle, 1.2, bulle.avant, bulle.arriere, 4, 70, false, { uMin: 0.9, ecart: 0.006 }), m.toit);

    // Pièces en carbone et passages de roue
    const carbone = M.carbone();
    for (const g of M.peint()) poser(g, m.toit);
    for (const s of [1, -1]) for (const [z, r] of [[R.zAvant, R.rayonAvant], ...(M.detail.carenee ? [] : [[R.zArriere, R.rayonArriere]])])
      carbone.push(new CylinderGeometry(r + .02, r + .02, .20, 36, 1, true, -.25, Math.PI + .5).rotateZ(Math.PI / 2).translate(.74 * s, r, z));
    poser(fusion(carbone), m.carbone);

    const { phares, feux } = M.lumieres();
    poser(fusion(phares), m.phare);
    poser(fusion(M.neons()), m.neon);
    poser(fusion(feux), m.feu);

    // Échappements et flammes de nitro
    const sorties: BufferGeometry[] = [], S = M.sorties;
    for (const [x, y] of S.points) {
      sorties.push(new CylinderGeometry(S.rayon, S.rayon * .9, .16, 28, 1, true).rotateX(Math.PI / 2).scale(S.etire, 1, 1).translate(x, y, S.z));
      sorties.push(new TorusGeometry(S.rayon, .009, 8, 32).scale(S.etire, 1, 1).translate(x, y, S.z - .08));
      poser(new CircleGeometry(S.rayon * .9, 24).rotateY(Math.PI).scale(S.etire, 1, 1).translate(x, y, S.z - .02), m.chaleur);
      const f = new Mesh(new CylinderGeometry(.012, .072, 1.25, 18, 8, true).translate(0, .625, 0).rotateX(-Math.PI / 2), m.flamme);
      f.position.set(x, y, S.z - .06);
      f.visible = false;
      c.add(f);
      this.flammes.push(f);
    }
    poser(fusion(sorties), m.jante);

    // Phares : deux cônes pour la brume ; la tache au sol est dessinée par la route
    const [px, py, pz] = M.phare;
    const cones = this.cones = new Mesh(mergeGeometries([1, -1].map((s) => new CylinderGeometry(1.7, .06, 11, 28, 1, true).translate(0, 5.5, 0).rotateX(Math.PI / 2 + .035).rotateY(.035 * s).translate(px * s, py, pz)))!, m.faisceau);
    cones.renderOrder = 5;
    c.add(cones);

    for (const [mat, liste] of pieces) c.add(new Mesh(fusion(liste), mat));

    // Roues
    for (const avant of [true, false]) for (const s of [1, -1]) {
      const rayon = avant ? R.rayonAvant : R.rayonArriere;
      const { roue, flou } = creerRoue(rayon, avant ? R.largeurAvant : R.largeurArriere, m, s, M.jante);
      const pivot = new Group();
      pivot.position.set((avant ? R.xAvant : R.xArriere) * s, rayon, avant ? R.zAvant : R.zArriere);
      pivot.add(roue);
      this.groupe.add(pivot);
      this.roues.push({ pivot, roue, flou, avant, rayon });
    }

    const halo = new Mesh(new PlaneGeometry(5.2, 7.8).rotateX(0), m.halo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = .02;
    halo.position.z = (nez + poupe) / 2;
    halo.scale.y = (nez - poupe) / 4.5;
    halo.renderOrder = 2;
    this.groupe.add(halo);
    m.carbone.side = DoubleSide;

    // Reflet au sol : géométries partagées, matériaux simplifiés
    const peint = this.peintReflet = materiauReflet(0xffffff);
    const copies = new Map<Material, Material>([[m.caisse, peint], [m.toit, peint], [m.vitre, materiauReflet(0x10141f)]]);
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

  private readonly cones: Mesh;
  private readonly peintReflet: ShaderMaterial;

  /** Applique peinture, finition et néons. */
  peindre(t: Tenue) {
    const p = CONFIG.peintures[t.peinture], f = CONFIG.finitions[t.finition], n = CONFIG.neons[t.neon].couleur, m = this.materiaux;
    for (const x of [m.caisse, m.toit]) {
      x.color.setHex(p.couleur);
      x.metalness = p.metal;
      x.roughness = f.grain;
      x.clearcoat = f.vernis;
      x.clearcoatRoughness = f.vernis < .5 ? .3 : .035;
    }
    // Teinte des bords : la couleur opposée de la palette de nuit, magenta pour les bleus, cyan pour les autres
    const c = new Color(p.couleur), h = { h: 0, s: 0, l: 0 };
    c.getHSL(h);
    c.setHex(h.h > .45 && h.h < .72 && h.s > .3 ? 0xd13ce0 : h.h < .12 || h.h > .85 ? 0xb03cff : 0x2fd0e8);
    m.nacre.value.set(c.r, c.g, c.b, f.nacre);
    this.peintReflet.uniforms.couleur.value.setHex(p.couleur);
    this.neonBase.setHex(n).multiplyScalar(3);
    m.halo.uniforms.couleur.value.setHex(n);
  }

  /** Ce que la peinture reflète. three.js n'applique envMapIntensity que si la texture est posée sur le matériau lui-même. */
  environner(t: Texture | null) {
    this.groupe.traverse((o) => {
      const m = (o as Mesh).material;
      if (m instanceof MeshStandardMaterial) m.envMap = t;
    });
  }

  set faisceauVisible(oui: boolean) { this.cones.visible = oui; }
  /** Petit coup de suspension. */
  poserAuSol() { this.hauteur = .09; this.hauteurV = 0; }

  /** Éclairage de l'introduction : 0 éteint, 1 normal ; un peu plus pendant l'allumage. */
  phares = 1;
  neons = 1;
  private readonly phareBase = new Color(CONFIG.palette.phare).multiplyScalar(5);
  private readonly neonBase = new Color();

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
    const R = this.modele.forme.roues;
    cible.set((arriere ? R.xArriere : R.xAvant) * cote, 0.03, arriere ? R.zArriere : R.zAvant);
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
