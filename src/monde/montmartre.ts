import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, PlaneGeometry, Quaternion, SphereGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { feuillage } from '../rendu/textures';
import { materiauObjet, type Source } from './commun';
import type { Points } from './decor';
import { colorer } from './geometrie';
import type { Piste } from './piste';
import { Semis } from './semis';

const Y = new Vector3(0, 1, 0), UN = new Vector3(1, 1, 1);
const PIERRE = 0xb8aea4, AMBRE = new Color(CONFIG.palette.ambre), MAGENTA = new Color(CONFIG.palette.magenta);

/** Lieux du circuit, partagés avec le tracé qui leur réserve la place. */
export const LIEUX = {
  basilique: { x: 253, z: 80 },
  moulin: { x: -4, z: 190 },
  vignes: { x0: 128, x1: 178, z0: 36, z1: 114 },
  /** Escaliers de rue : pied, direction de la montée. */
  escaliers: [
    { x: -18.6, z: 62, cap: -Math.PI / 2 }, { x: 66, z: 178.5, cap: .1 }, { x: 247, z: 186, cap: .05 }, { x: 119, z: -110, cap: 2.35 },
  ],
} as const;

/** Pierre éclairée par des projecteurs au sol : la lumière propre diminue avec la hauteur. */
function illuminer(g: BufferGeometry, couleur: number, bas: number, haut: number, h0: number, h1: number, teinte = 0xffc890): BufferGeometry {
  const s = colorer(g, couleur), p = s.attributes.position, n = s.attributes.normal, e = s.attributes.emis, c = s.attributes.color, a = new Color(couleur), b = new Color(couleur).multiply(new Color(teinte)), t = new Color();
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - h0) / (h1 - h0))), rase = .45 + .55 * Math.max(0, -n.getX(i) * .75 + Math.abs(n.getZ(i)) * .35 - n.getY(i) * .4 + .25);
    e.setX(i, (bas + (haut - bas) * k) * rase);
    t.copy(b).lerp(a, k).toArray(c.array, i * 3);
  }
  return s;
}

/** Grande église blanche à dômes allongés, inventée, tournée vers -X. */
function basilique() {
  const b: BufferGeometry[] = [], pierre = (g: BufferGeometry, bas = .42, haut = .16) => b.push(illuminer(g, 0xd8d4d6, bas, haut, 0, 46));
  const boite = (l: number, h: number, p: number, x: number, y: number, z: number) => pierre(new BoxGeometry(l, h, p, 1, 5, 1).translate(x, y + h / 2, z));
  const dome = (r: number, h: number, x: number, y: number, z: number) => {
    const profil: Vector2[] = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; profil.push(new Vector2(r * Math.pow(Math.cos(t * Math.PI / 2), .72), h * Math.pow(t, .92))); }
    pierre(new LatheGeometry(profil, 24).translate(x, y, z), .5, .22);
    // Tambour percé de baies éclairées
    pierre(new CylinderGeometry(r * .97, r * 1.02, r * 1.05, 24, 2).translate(x, y - r * .5, z));
    for (let i = 0; i < 12; i++) b.push(colorer(new BoxGeometry(.12, r * .62, r * .17).translate(r * 1.0, 0, 0).rotateY(i * Math.PI / 6).translate(x, y - r * .5, z), 0xffb060, 1.5));
    pierre(new CylinderGeometry(r * 1.10, r * 1.10, r * .1, 24).translate(x, y, z), .6, .3);
    // Lanternon
    pierre(new CylinderGeometry(r * .13, r * .16, h * .22, 10).translate(x, y + h * 1.06, z), .7, .5);
    pierre(new ConeGeometry(r * .17, h * .2, 10).translate(x, y + h * 1.27, z), .7, .5);
  };
  // Façades : contreforts, corniches et hautes baies en plein cintre dans leur encadrement
  const facade = (l: number, h: number, x: number, z: number, angle: number) => {
    const pose = (g: BufferGeometry, bas = .42, haut = .16) => pierre(g.rotateY(angle).translate(x, 0, z), bas, haut), n = Math.max(2, Math.round(l / 3.6)), pas = l / n;
    for (let i = 0; i <= n; i++) pose(new BoxGeometry(.6, h, .55, 1, 4, 1).translate(-l / 2 + i * pas, h / 2, .2), .56, .24);
    pose(new BoxGeometry(l + .8, .35, .6).translate(0, h * .30, .22), .62, .5); pose(new BoxGeometry(l + 1, .5, .9).translate(0, h - .25, .3), .7, .4); pose(new BoxGeometry(l + .9, .9, .8).translate(0, .45, .3), .3, .3);
    for (let i = 0; i < n; i++) {
      const u = -l / 2 + (i + .5) * pas, b0 = h * .36, hb = h * .34, r = pas * .20;
      pose(new BoxGeometry(r * 2 + .5, hb, .2).translate(u, b0 + hb / 2, .1), .62, .34);
      pose(new CylinderGeometry(r + .25, r + .25, .2, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(-Math.PI / 2).translate(u, b0 + hb, .1), .62, .34);
      const allume = (i * 7 + Math.round(x + z)) % 3 !== 0, c = allume ? 0xffa850 : 0x141a30, f = allume ? .85 : .5;
      b.push(colorer(new BoxGeometry(r * 2, hb, .08).translate(u, b0 + hb / 2, .24).rotateY(angle).translate(x, 0, z), c, f));
      b.push(colorer(new CylinderGeometry(r, r, .08, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(-Math.PI / 2).translate(u, b0 + hb, .24).rotateY(angle).translate(x, 0, z), c, f));
      b.push(colorer(new BoxGeometry(.09, hb + r * .8, .1).translate(u, b0 + hb / 2 + r * .4, .27).rotateY(angle).translate(x, 0, z), 0x6a5a50, .12));
    }
  };
  for (const s of [1, -1]) { facade(23.5, 11, 4, s * 17, s > 0 ? 0 : Math.PI); facade(5.6, 11, -8, s * 14, -Math.PI / 2); facade(5.6, 11, 16, s * 14, Math.PI / 2); facade(3.2, 14, -13, s * 9.2, -Math.PI / 2); }
  facade(21.5, 14, 17, 0, Math.PI / 2);
  boite(44, 1.2, 40, 0, -1.2, 0);
  boite(30, 14, 22, 2, 0, 0);
  boite(24, 11, 34, 4, 0, 0);
  boite(6, 17, 15, -14, 0, 0);
  // Porche à trois arches, éclairé de l'intérieur
  for (const z of [-4.6, 0, 4.6]) {
    b.push(colorer(new BoxGeometry(.3, 5.2, 2.7).translate(-17.1, 3.4, z), 0xffa850, 1.25));
    b.push(colorer(new CylinderGeometry(1.35, 1.35, .3, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(-17.1, 6, z), 0xffa850, 1.25));
  }
  for (const z of [-6.9, -2.3, 2.3, 6.9]) boite(1, 8, .8, -17.4, 0, z);
  boite(1.2, 1, 16, -17.3, 8, 0);
  pierre(new CylinderGeometry(.01, 5.2, 4.2, 4, 1).rotateY(Math.PI / 4).scale(.6, 1, 1.5).translate(-14, 19.1, 0));
  boite(31, .7, 23, 2, 14, 0); boite(25, .6, 35, 4, 11, 0);
  dome(7.2, 19, 3, 25.5, 0);
  for (const s of [1, -1]) { dome(3.0, 8, -6.5, 18.5, s * 10.5); dome(3.0, 8, 12.5, 18.5, s * 10.5); }
  // Clocher
  boite(5.2, 31, 5.2, 21, 0, 0); boite(6, .8, 6, 21, 31, 0);
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) b.push(colorer(new BoxGeometry(.15, 5.5, 1.5).translate(2.62, 0, 0).rotateY(a).translate(21, 26, 0), 0xffb060, 1.3));
  pierre(new ConeGeometry(3.7, 8, 4).rotateY(Math.PI / 4).translate(21, 35.8, 0));
  return mergeGeometries(b)!;
}

/** Volée de marches : départ en bas à l'origine, montée vers +Z. */
function volee(marches: number, largeur: number, giron: number, h: number, paliers = 14) {
  const b: BufferGeometry[] = [];
  let z = 0;
  const L = marches * giron + Math.floor(marches / paliers) * 1.6;
  for (let i = 0; i < marches; i++) {
    const g = giron + (i % paliers === paliers - 1 ? 1.6 : 0);
    b.push(colorer(new BoxGeometry(largeur, h * 1.02, g + .02).translate(0, h * (i + .5), z + g / 2), i % 2 ? PIERRE : 0xa69c92));
    // Nez de marche usé, plus clair
    b.push(colorer(new BoxGeometry(largeur, .035, .07).translate(0, h * (i + 1), z + .02), 0xf0e8dc, .035));
    z += g;
  }
  return { pieces: b, longueur: L, hauteur: marches * h };
}

/** Escalier de rue : deux murs, une main courante au milieu et des lanternes. */
function escalier() {
  const { pieces: b, longueur: L, hauteur: H } = volee(42, 7, .42, .165), pente = Math.atan2(H, L), long = Math.hypot(L, H);
  for (const s of [1, -1]) {
    b.push(colorer(new BoxGeometry(.7, 3.2, long).rotateX(-pente).translate(s * 3.85, H / 2 - .7, L / 2), 0x8a8078));
    b.push(colorer(new BoxGeometry(.9, .16, long).rotateX(-pente).translate(s * 3.85, H / 2 + .98, L / 2), PIERRE));
  }
  b.push(colorer(new BoxGeometry(.06, .06, long).rotateX(-pente).translate(0, H / 2 + 1.05, L / 2), 0x1c2430));
  for (let i = 0; i <= 8; i++) b.push(colorer(new BoxGeometry(.05, 1.05, .05).translate(0, H * i / 8 + .52, L * i / 8), 0x1c2430));
  for (const t of LANTERNES_ESCALIER) b.push(lanterne(3.4).translate(0, H * t, L * t));
  // Mur du haut, percé d'une porte éclairée
  b.push(colorer(new BoxGeometry(16, 9, .8).translate(0, H + 2, L + 3.2), 0x6e6864), colorer(new BoxGeometry(8.4, .5, 4).translate(0, H - .25, L + 1.6), PIERRE));
  b.push(colorer(new BoxGeometry(1.8, 2.8, .1).translate(0, H + 1.4, L + 2.76), 0xffa850, 1.1));
  for (const x of [-4.6, 4.6]) b.push(colorer(new BoxGeometry(1.3, 1.7, .1).translate(x, H + 3.6, L + 2.76), 0xffb468, .9));
  return { geo: mergeGeometries(b)!, L, H };
}
const LANTERNES_ESCALIER = [.12, .5, .92];

/** Réverbère ancien à quatre vitres. */
export function lanterne(h = 4.4): BufferGeometry {
  const fer = 0x1e2a2c;
  return mergeGeometries([
    colorer(new CylinderGeometry(.045, .075, h - .4, 8).translate(0, (h - .4) / 2, 0), fer),
    colorer(new CylinderGeometry(.13, .2, .7, 8).translate(0, .35, 0), fer),
    colorer(new CylinderGeometry(.10, .10, .08, 8).translate(0, h * .55, 0), fer),
    colorer(new BoxGeometry(.7, .04, .04).translate(0, h - .75, 0), fer),
    colorer(new CylinderGeometry(.24, .14, .52, 4).rotateY(Math.PI / 4).translate(0, h - .12, 0), 0xffb060, 5),
    colorer(new ConeGeometry(.30, .26, 4).rotateY(Math.PI / 4).translate(0, h + .28, 0), fer),
    colorer(new SphereGeometry(.05, 6, 5).translate(0, h + .45, 0), fer),
  ])!;
}

/** Pied de vigne palissé : piquet, fil et feuilles. */
function rang() {
  const r = hasard(21), b: BufferGeometry[] = [
    colorer(new BoxGeometry(.07, 1.7, .07).translate(0, .85, -1.55), 0x8a7a64),
    colorer(new CylinderGeometry(.03, .06, .8, 4).translate(0, .4, 0), 0x4a3c30),
    colorer(new BoxGeometry(.015, .015, 3.2).translate(0, 1.5, 0), 0x9098a8),
  ];
  for (let i = 0; i < 9; i++) {
    const t = .85 + r() * .4, f = colorer(new PlaneGeometry(t, t).rotateY(Math.PI / 2 + (r() - .5) * 1.1).rotateX((r() - .5) * .5).translate((r() - .5) * .3, .85 + r() * .65, -1.5 + i * .37), 0x8fd070, 0, true);
    const n = f.attributes.normal;
    for (let k = 0; k < n.count; k++) n.setXYZ(k, (k % 2 ? .6 : -.6), .7, .2);
    b.push(f);
  }
  return mergeGeometries(b)!;
}

/** Guirlande tendue en travers de la rue. */
function guirlande(portee: number) {
  const b: BufferGeometry[] = [], n = 23;
  let px = -portee / 2, py = 6.6;
  for (let i = 0; i <= n; i++) {
    const t = i / n * 2 - 1, x = t * portee / 2, y = 5.4 + 1.2 * t * t;
    if (i) { const l = Math.hypot(x - px, y - py); b.push(colorer(new BoxGeometry(l, .018, .018).rotateZ(Math.atan2(y - py, x - px)).translate((x + px) / 2, (y + py) / 2, 0), 0x14161e)); }
    if (i && i < n) b.push(colorer(new SphereGeometry(.075, 6, 5).translate(x, y - .11, 0), [0xffb868, 0xffb868, 0xff50a8, 0x50e0ff][i % 4], 4.5));
    px = x; py = y;
  }
  for (const s of [1, -1]) b.push(colorer(new CylinderGeometry(.05, .08, 6.7, 7).translate(s * portee / 2, 3.35, 0), 0x1e2a2c));
  return mergeGeometries(b)!;
}

export function creerMontmartre(piste: Piste, points: Points, sources: Source[]) {
  const groupe = new Group(), semis: Semis[] = [], droit = materiauObjet({ droit: true }), objet = materiauObjet(), q = new Quaternion(), p = new Vector3();
  const w = piste.demiLargeur;
  /** Altitude d'un point fixe, ramenée au monde plat que soulèvent les shaders. */
  const plat = (x: number, y: number, z: number) => new Vector3(x, y - piste.hauteur(x, z), z);
  const lampe = (v: Vector3, t: number, force: number, c = AMBRE, reflet = false) => {
    points.push({ p: v, c, t, reflet });
    if (force) sources.push({ x: v.x, z: v.z, couleur: c, force, hauteur: Math.max(3, Math.min(v.y, 7)) });
  };
  const planter = (geo: BufferGeometry, x: number, y: number, z: number, cap = 0) => {
    const m = new Mesh(geo, droit);
    m.position.set(x, y, z); m.rotation.y = cap; m.frustumCulled = false;
    groupe.add(m);
    return m;
  };

  // Basilique, parvis et grand escalier tourné vers les lacets
  const B = LIEUX.basilique, sol = piste.hauteur(B.x, B.z) + .8;
  planter(basilique(), B.x, .8, B.z);
  const grand = volee(34, 17, .40, .20, 17), bas = sol - 1 - grand.hauteur;
  for (const s of [1, -1]) grand.pieces.push(colorer(new BoxGeometry(1.1, 1.3, grand.longueur + .6).rotateX(-Math.atan2(grand.hauteur, grand.longueur)).translate(s * 9, grand.hauteur / 2 + .35, grand.longueur / 2), PIERRE));
  const xBas = B.x - 21.5 - grand.longueur;
  planter(mergeGeometries(grand.pieces)!, xBas, bas - piste.hauteur(xBas, B.z), B.z, Math.PI / 2);
  for (const s of [1, -1]) for (const t of [.05, .5, .97]) {
    const x = xBas + grand.longueur * t, z = B.z + s * 9, y = bas + grand.hauteur * t + .9;
    planter(lanterne(3.2), x, y - piste.hauteur(x, z), z);
    lampe(plat(x, y + 3.1, z), .8, .7);
  }
  for (const [dx, dz] of [[-19, -9], [-19, 9], [4, 20], [4, -20], [26, 0]]) sources.push({ x: B.x + dx, z: B.z + dz, couleur: AMBRE, force: 1.6, hauteur: 6 });
  points.push({ p: plat(B.x + 3, sol + 51.5, B.z), c: MAGENTA, t: 1.1, reflet: false });

  // Escaliers de rue
  const e = escalier();
  semis.push(new Semis(e.geo, droit, LIEUX.escaliers.map((s) => new Matrix4().compose(p.set(s.x, .1, s.z), q.setFromAxisAngle(Y, s.cap), UN)), { rayon: 22, portee: 260 }));
  for (const s of LIEUX.escaliers) for (const t of LANTERNES_ESCALIER) {
    const x = s.x + Math.sin(s.cap) * e.L * t, z = s.z + Math.cos(s.cap) * e.L * t;
    lampe(plat(x, piste.hauteur(s.x, s.z) + .1 + e.H * t + 3.3, z), .95, 1);
  }

  // Vignes : rangs qui descendent la pente, sous des fils de lampions
  const V = LIEUX.vignes, r = hasard(8), pieds: Matrix4[] = [], teintes: Color[] = [], ech = new Vector3();
  for (let x = V.x0; x <= V.x1; x += 2.5) for (let z = V.z0; z <= V.z1; z += 3.2) {
    if (Math.abs(z - 75) < 2) continue; // allée
    pieds.push(new Matrix4().compose(p.set(x, 0, z), q.setFromAxisAngle(Y, r() < .5 ? 0 : Math.PI), ech.set(1, .9 + r() * .3, 1)));
    teintes.push(new Color().setHSL(.20 + r() * .10 - (r() < .15 ? .13 : 0), .55, .42 + r() * .16));
  }
  semis.push(new Semis(rang(), materiauObjet({ feuillage: feuillage() }), pieds, { rayon: 3, portee: 170, couleurs: teintes }));
  const poteaux: Matrix4[] = [];
  for (let z = V.z0 + 6; z < V.z1; z += 17) {
    poteaux.push(new Matrix4().compose(p.set((V.x0 + V.x1) / 2, 0, z), q.identity(), UN));
    for (let k = 0; k < 5; k++) lampe(new Vector3(V.x0 + 5 + k * 10, 4.4, z), .42, .75, k % 3 === 1 ? MAGENTA : AMBRE);
  }
  semis.push(new Semis(guirlande(V.x1 - V.x0), objet, poteaux, { rayon: 27 }));
  // Murets de pierre et cabane du vigneron
  const muret: BufferGeometry[] = [];
  for (const x of [V.x0 - 2.5, V.x1 + 2.5]) for (let z = V.z0 - 3; z < V.z1 + 3; z += 3) muret.push(colorer(new BoxGeometry(.5, .9, 3.02).translate(x, .45, z + 1.5), 0x9a9088), colorer(new BoxGeometry(.62, .1, 3.02).translate(x, .93, z + 1.5), PIERRE));
  const mur = new Mesh(mergeGeometries(muret)!, objet);
  mur.frustumCulled = false;
  groupe.add(mur);
  planter(mergeGeometries([
    colorer(new BoxGeometry(5, 3, 4).translate(0, 1.5, 0), 0xa89a88), colorer(new CylinderGeometry(.1, 3.9, 2, 4).rotateY(Math.PI / 4).translate(0, 4, 0), 0x5a3a34),
    colorer(new BoxGeometry(.1, 1.2, 1).translate(-2.52, 1.7, .9), 0xffb060, 1.6), colorer(new BoxGeometry(.1, 1.2, 1).translate(2.52, 1.7, .9), 0xffb060, 1.6), colorer(new BoxGeometry(1.1, 2.1, .1).translate(0, 1.05, -2.02), 0x4a6a58),
  ])!, (V.x0 + V.x1) / 2, 0, 75);

  // Moulin : dans l'axe de la ligne droite, ses ailes tournent
  const M = LIEUX.moulin, tour = mergeGeometries([
    illuminer(new CylinderGeometry(3.3, 4.8, 13, 12, 4).translate(0, 6.5, 0), 0xa04a48, .75, .3, 0, 13, 0xffa080),
    colorer(new ConeGeometry(4.1, 4, 12).translate(0, 15, 0), 0x2c3040), colorer(new CylinderGeometry(3.6, 3.6, .3, 12).translate(0, 13.1, 0), 0xffa850, 2.2),
    colorer(new CylinderGeometry(5.6, 5.6, .3, 16).translate(0, 4.2, 0), 0x5a4038), colorer(new CylinderGeometry(5.65, 5.65, .09, 24, 1, true).translate(0, 5.15, 0), 0xff50a8, 2.6),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => colorer(new BoxGeometry(.08, 1, .08).translate(5.55, 4.8, 0).rotateY(i * Math.PI / 4), 0x3a2c2c)),
    ...[-1, 0, 1].map((i) => colorer(new BoxGeometry(1, 1.5, .2).translate(0, 8.6 - Math.abs(i) * 5.9, -3.95 - Math.abs(i) * .6).rotateY(i * .7), 0xffb868, 1.7)),
    colorer(new CylinderGeometry(.35, .35, 2, 8).rotateX(Math.PI / 2).translate(0, 13.6, -3.9), 0x2a2020),
  ])!;
  planter(tour, M.x, 0, M.z);
  const pale: BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, x: BufferGeometry[] = [colorer(new BoxGeometry(.22, 9.4, .16).translate(0, 4.7, 0), 0x3a2c2c)];
    for (let k = 0; k < 9; k++) x.push(colorer(new BoxGeometry(1.9, .08, .08).translate(.95, 1.6 + k * .92, 0), 0x5a4840), colorer(new SphereGeometry(.10, 6, 5).translate(1.9, 1.6 + k * .92, -.08), k % 2 ? 0xff50a8 : 0xffb868, 5), colorer(new SphereGeometry(.10, 6, 5).translate(0, 1.6 + k * .92, -.16), 0xffb868, 5));
    x.push(colorer(new BoxGeometry(.06, 7.6, .06).translate(1.9, 5.3, 0), 0x5a4840));
    pale.push(...x.map((g) => g.rotateZ(a)));
  }
  const ailes = planter(mergeGeometries(pale)!, M.x, 13.6, M.z - 5.1);
  for (const s of [1, -1]) lampe(new Vector3(M.x + s * 6, 5.2, M.z - 4), 1.3, 1.6, s > 0 ? AMBRE : MAGENTA);
  points.push({ p: new Vector3(M.x, 13.6, M.z - 5.6), c: AMBRE, t: 1.6, reflet: false });

  // Guirlandes : ligne droite de départ et place du sommet
  const fils: Matrix4[] = [], sommet = piste.reperer(262, 168).distance;
  for (const d of [-70, -52, -34, 16, 34, 52, 70, sommet - 46, sommet - 30, sommet - 14, sommet + 2, sommet + 18]) {
    piste.point(d, 0, p);
    const i = piste.reperer(p.x, p.z);
    fils.push(new Matrix4().compose(p, q.setFromAxisAngle(Y, i.cap), UN));
    for (const [k, c] of [[-6, AMBRE], [0, MAGENTA], [6, AMBRE]] as const) lampe(piste.point(d, k).setY(5.4).clone(), .36, .42, c, true);
  }
  semis.push(new Semis(guirlande(w * 2 + 3), objet, fils, { rayon: 11, portee: 260 }));

  return { groupe, semis, animer: (dt: number) => { ailes.rotation.z -= dt * .55; } };
}
