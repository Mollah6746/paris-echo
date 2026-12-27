import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Matrix4, PlaneGeometry, Quaternion, Shape, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { telephone } from '../coeur/appareil';
import { hasard } from '../coeur/maths';
import { COMMERCES, feuillage } from '../rendu/textures';
import type { Boutique } from './boutiques';
import { materiauObjet, type Source } from './commun';
import { colorer } from './geometrie';
import { Semis } from './semis';
import { PARVIS, SEINE, type Piste } from './piste';

const Y = new Vector3(0, 1, 0);
const boite = (l: number, h: number, p: number, x: number, y: number, z: number, c: number, e = 0) => colorer(new BoxGeometry(l, h, p).translate(x, y, z), c, e);

/** `leger` : moins de feuilles, plus grandes, pour les arbres lointains. */
export function arbre(leger = false) {
  const r = hasard(5), pieces: BufferGeometry[] = [
    colorer(new CylinderGeometry(.13, .21, 3.6, leger ? 4 : 8, 1, leger).translate(0, 1.95, 0), 0x6a6458),
  ];
  if (!leger) pieces.push(colorer(new CylinderGeometry(.75, .75, .05, 16).translate(0, .18, 0), 0x181a22));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + .5;
    pieces.push(colorer(new CylinderGeometry(.045, .09, 2.3, leger ? 3 : 5, 1, true).translate(0, 1.15, 0).rotateZ(-.55).rotateY(a).translate(0, 3.5, 0), 0x5a5448));
  }
  for (let i = 0; i < 21; i++) {
    const garde = !leger || i % 2 === 0;
    const a = r() * 6.283, d = Math.sqrt(r()) * 1.75, y = 4.4 + r() * 2.9 - 0, t = (1.5 + r() * .8) * (leger ? 1.32 : 1);
    const f = colorer(new PlaneGeometry(t, t).rotateX((r() - .5) * 1.7).rotateY(a).translate(Math.cos(a) * d, y, Math.sin(a) * d), 0xffffff, 0, true);
    // Normales rayonnantes et sommet assombri : volume doux malgré des plans
    const p = f.attributes.position, n = f.attributes.normal, c = f.attributes.color, v = new Vector3();
    for (let k = 0; k < p.count; k++) {
      v.set(p.getX(k), p.getY(k) - 5.2, p.getZ(k)).normalize();
      n.setXYZ(k, v.x, -v.y * .6, v.z);
      const o = 1.15 - .16 * (p.getY(k) - 4);
      c.setXYZ(k, o, o, o * .9);
    }
    if (garde) pieces.push(f);
  }
  return mergeGeometries(pieces)!;
}

function banc() {
  const b: BufferGeometry[] = [];
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) b.push(boite(1.9, .035, .11, 0, .62, s * (.14 + i * .13), 0x3f6a55));
    for (let i = 0; i < 2; i++) b.push(boite(1.9, .10, .03, 0, .86 + i * .14, s * .06, 0x3f6a55));
    b.push(boite(.05, .46, .5, s * .8, .39, 0, 0x1a1e24), boite(.05, .9, .07, s * .8, .6, 0, 0x1a1e24));
  }
  return mergeGeometries(b)!;
}

function terrasse() {
  const b: BufferGeometry[] = [];
  const chaise = (x: number, z: number, a: number) => {
    const g = [new BoxGeometry(.4, .03, .4).translate(0, .62, 0), new BoxGeometry(.4, .42, .03).translate(0, .86, -.19)];
    for (const i of [1, -1]) for (const j of [1, -1]) g.push(new BoxGeometry(.025, .46, .025).translate(i * .17, .39, j * .17));
    b.push(colorer(mergeGeometries(g)!.rotateY(a).translate(x, 0, z), 0xa06a48));
  };
  for (const x of [-1.45, 0, 1.45]) {
    b.push(colorer(new CylinderGeometry(.31, .31, .03, 16).translate(x, .90, 0), 0xc8c4bc), colorer(new CylinderGeometry(.025, .025, .7, 6).translate(x, .53, 0), 0x202028), colorer(new CylinderGeometry(.18, .18, .02, 12).translate(x, .18, 0), 0x202028));
    // Bougie sur la table
    b.push(colorer(new CylinderGeometry(.03, .03, .07, 6).translate(x + .08, .95, .04), 0xffa040, 5));
    chaise(x - .28, -.48, .15); chaise(x + .25, .50, Math.PI - .2);
  }
  return mergeGeometries(b)!;
}

/** Citadine garée, inventée : deux profils extrudés à bords arrondis. */
/** `eclairee` : légers reflets sur la carrosserie et les vitres, veilleuses allumées. */
export function citadine(leger = false, eclairee = false) {
  const profil = (pts: number[][]) => { const s = new Shape(); pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y))); s.closePath(); return s; };
  const extruder = (pts: number[][], l: number, b: number, c: number, emis = 0) => colorer(new ExtrudeGeometry(profil(pts), { depth: leger ? l : l - b * 2, bevelEnabled: !leger, bevelSize: b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, -(leger ? l / 2 : l / 2 - b)).rotateY(-Math.PI / 2), c, emis);
  const p = [
    extruder([[-1.9, .42], [-1.92, .78], [-1.75, .92], [.75, .90], [1.65, .76], [1.86, .58], [1.86, .34], [-1.8, .32]], 1.68, .10, 0xffffff, eclairee ? .035 : 0),
    extruder([[-1.72, .92], [-1.45, 1.36], [-.05, 1.42], [.82, .92]], 1.42, .10, eclairee ? 0x243250 : 0x0c1018, eclairee ? .3 : 0),
    extruder([[-1.40, 1.38], [-.05, 1.445], [-.05, 1.455], [-1.38, 1.40]], 1.30, .06, 0xffffff, eclairee ? .07 : 0),
    boite(1.60, .14, .05, 0, .42, 1.95, 0x101218), boite(1.60, .16, .05, 0, .42, -2.0, 0x101218),
  ];
  for (const s of [1, -1]) {
    p.push(boite(.30, .09, .04, s * .60, .72, 1.86, 0xb8c4d8, eclairee ? .75 : .05), boite(.34, .07, .04, s * .60, .78, -2.02, eclairee ? 0xc01024 : 0x7a0a18, eclairee ? 1 : .5));
    // Reflet de la rue le long de l'épaule
    if (eclairee) p.push(boite(.02, .035, 2.9, s * .85, .80, -.2, 0x9fc4ff, .22));
    if (!leger) p.push(boite(.12, .10, .16, s * .92, .98, .55, 0x14161e));
    for (const z of [1.18, -1.22]) {
      p.push(colorer(new CylinderGeometry(.32, .32, .22, leger ? 7 : 14).rotateZ(Math.PI / 2).translate(s * .76, .32, z), 0x0a0b0e));
      if (!leger) p.push(colorer(new CylinderGeometry(.19, .19, .24, 8).rotateZ(Math.PI / 2).translate(s * .76, .32, z), 0x6a7080));
    }
  }
  return mergeGeometries(p)!;
}

function cheminee() {
  const b = [boite(1.9, 2.6, .8, 0, 1.3, 0, 0x6a5a58)];
  for (let i = 0; i < 5; i++) b.push(colorer(new CylinderGeometry(.10, .13, .5, 7).translate(-.72 + i * .36, 2.85, 0), 0x9a5a48));
  return mergeGeometries(b)!;
}

export function creerMobilier(piste: Piste, boutiques: Boutique[], toits: { p: Vector3; cap: number }[], sources: Source[]) {
  const liste: Semis[] = [], r = hasard(404), w = piste.demiLargeur, p = new Vector3();
  const objet = materiauObjet();
  const { quai, tour } = piste.definition;
  /** Ponts et parvis de la tour : rien ne gêne la vue. */
  const degage = (q: Vector3) => !!tour && (q.z > PARVIS.rive0 - 8 && q.z < PARVIS.rive1 + 8 || Math.abs(q.x) < 45 && q.z > -170 && q.z < 385);
  const surQuai = (q: Vector3) => !!quai && q.x < -4 && Math.abs(q.z) < 175;
  const sousPont = (q: Vector3, m: number) => !!quai && Math.abs(q.z - SEINE.pont) < SEINE.pontDemi + m && q.x < 48;
  type Pose = { p: Vector3; a: number; e: number; c?: Color };
  const semer = (geo: BufferGeometry, mat: Material, poses: Pose[], portee: number, rayon: number, loin?: { geo: BufferGeometry; distance: number }) => {
    const q = new Quaternion(), e = new Vector3();
    liste.push(new Semis(geo, mat, poses.map((o) => new Matrix4().compose(o.p, q.setFromAxisAngle(Y, o.a), e.setScalar(o.e))),
      poses[0]?.c ? { portee, rayon, loin, couleurs: poses.map((o) => o.c!) } : { portee, rayon, loin }));
  };
  const cap = (d: number) => { const i = Math.floor(d / piste.pas) % piste.n; return Math.atan2(piste.tx[i], piste.tz[i]); };
  /** Reste sur le trottoir, même à l'intérieur d'un virage serré. */
  const valide = (q: Vector3, e: number) => { const t = piste.reperer(q.x, q.z); return Math.hypot(q.x - piste.x[t.indice], q.z - piste.z[t.indice]) > Math.abs(e) - .6; };

  const arbres: Pose[] = [], bancs: Pose[] = [], autos: Pose[] = [];
  const peintures = [0x8c96aa, 0x2c3550, 0x5a2438, 0x1c4654, 0xb0aca4, 0x23252e, 0x6a5a44].map((c) => new Color(c));
  for (const s of [1, -1]) {
    for (let d = 4 + (s > 0 ? 0 : 6); d < piste.longueur; d += 13) {
      piste.point(d, s * (w + 5.1), p);
      if (sousPont(p, 5) || degage(p) || !valide(p, w + 5.1)) continue;
      const quai = s < 0 && surQuai(p);
      if (!quai || Math.floor(d / 13) % 2) arbres.push({ p: p.clone(), a: r() * 6.28, e: .92 + r() * .28 });
      else bancs.push({ p: piste.point(d, s * (w + 6.6), new Vector3()).clone(), a: cap(d) + Math.PI / 2, e: 1 });
      if (!quai && r() < .4) bancs.push({ p: piste.point(d + 6.5, s * (w + 5.2), new Vector3()).clone(), a: cap(d) + Math.PI / 2, e: 1 });
    }
    for (let d = 3; d < piste.longueur; d += 5.2) {
      piste.point(d, s * (w + 2.75), p);
      if (r() > .62 || sousPont(p, 3) || degage(p) || (s < 0 && surQuai(p)) || !valide(p, w + 2.75)) continue;
      autos.push({ p: p.clone().setY(.15), a: cap(d) + (s > 0 ? Math.PI : 0), e: 1, c: peintures[Math.floor(r() * peintures.length)] });
    }
  }
  semer(arbre(), materiauObjet({ feuillage: feuillage() }), arbres, 260, 4, { geo: arbre(true), distance: 62 });
  semer(banc(), objet, bancs, 90, 1.5);
  const eclairee = telephone();
  semer(citadine(false, eclairee), objet, autos, 190, 3, { geo: citadine(true, eclairee), distance: 38 });

  const tables: Pose[] = [];
  for (const b of boutiques) if (b.ouverte && COMMERCES[b.type].genre === 0) {
    const q = new Vector3(Math.sin(b.angle), 0, Math.cos(b.angle)).multiplyScalar(2.0).add(b.p).setY(0);
    tables.push({ p: q, a: b.angle, e: 1 });
    sources.push({ x: q.x, z: q.z, couleur: new Color(0xffa04a), force: .5, hauteur: 1.6 });
  }
  const droit = materiauObjet({ droit: true });
  semer(terrasse(), droit, tables, 90, 3);
  semer(cheminee(), droit, toits.map((t) => ({ p: t.p, a: t.cap, e: 1 })), 320, 3);
  return liste;
}
