import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { borner, lisser } from '../coeur/maths';

/** Repère voiture : +Z vers l'avant, +X à gauche, Y vers le haut, sol à y = 0. */
export type Ligne = ReadonlyArray<readonly [z: number, x: number, y: number]>;
export type Surface = (u: number, z: number, cible: Vector3) => Vector3;
export interface Roues { zAvant: number; zArriere: number; rayonAvant: number; rayonArriere: number; xAvant: number; xArriere: number; largeurAvant: number; largeurArriere: number }

/** Dessin d'une carrosserie : quelques lignes tendues d'avant en arrière. */
export interface Dessin {
  nez: number; poupe: number; roues: Roues;
  /** Du bas de porte vers l'axe du capot. */
  caisse: readonly [bas: Ligne, flanc: Ligne, epaule: Ligne, aile: Ligne, capot: Ligne, axe: Ligne];
  bulle: { avant: number; arriere: number; lignes: readonly Ligne[]; cintrage: number };
  /** Arrondi du nez et de la poupe, vus de dessus. */
  cintrageNez: number; cintragePoupe: number;
  /** Creux des portes entre les ailes. */
  creux: number;
}

/** Interpolation cubique monotone d'une ligne de carrosserie : lisse, sans bosses parasites. */
function lire(ligne: Ligne, z: number, k: 1 | 2): number {
  const n = ligne.length;
  if (z >= ligne[0][0]) return ligne[0][k];
  if (z <= ligne[n - 1][0]) return ligne[n - 1][k];
  let i = 0;
  while (z < ligne[i + 1][0]) i++;
  const pente = (a: number) => (ligne[a + 1][k] - ligne[a][k]) / (ligne[a + 1][0] - ligne[a][0]);
  const tangente = (a: number) => {
    if (a <= 0) return pente(0);
    if (a >= n - 1) return pente(n - 2);
    const p = pente(a - 1), q = pente(a);
    return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
  };
  const h = ligne[i + 1][0] - ligne[i][0], t = (z - ligne[i][0]) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ligne[i][k] + (t3 - 2 * t2 + t) * h * tangente(i)
    + (3 * t2 - 2 * t3) * ligne[i + 1][k] + (t3 - t2) * h * tangente(i + 1);
}

/** Tend une surface sur plusieurs lignes ; u va de 0 (première) à lignes.length - 1. */
function tendre(lignes: Ligne[], cintrage: (x: number, z: number) => number): Surface {
  const n = lignes.length, versAxe = lignes[n - 1][0][1] === 0;
  return (u, z, cible) => {
    const i = Math.min(Math.floor(u), n - 2), t = u - i;
    const lu = (j: number, k: 1 | 2) => {
      if (j < 0) return 2 * lire(lignes[0], z, k) - lire(lignes[1], z, k);
      if (j >= n && !versAxe) return 2 * lire(lignes[n - 1], z, k) - lire(lignes[n - 2], z, k);
      // Au-delà de l'axe : symétrie, pour un raccord parfaitement lisse.
      if (j >= n) return k === 1 ? -lire(lignes[2 * (n - 1) - j], z, k) : lire(lignes[2 * (n - 1) - j], z, k);
      return lire(lignes[j], z, k);
    };
    const cr = (k: 1 | 2) => {
      const a = lu(i - 1, k), b = lu(i, k), c = lu(i + 1, k), d = lu(i + 2, k);
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    };
    const x = cr(1);
    return cible.set(x, cr(2), z + cintrage(x, z));
  };
}


const p = new Vector3();

/** Maille une surface. Avec `symetrique`, la nappe traverse l'axe d'un seul tenant. */
export function mailler(s: Surface, uMax: number, zA: number, zB: number, nu: number, nz: number, symetrique: boolean, options: { uMin?: number; ecart?: number } = {}): BufferGeometry {
  const { uMin = 0, ecart = 0 } = options;
  const nappes = symetrique ? [0] : [1, -1];
  const pos: number[] = [], idx: number[] = [];
  for (const cote of nappes) {
    const base = pos.length / 3;
    const colonnes = symetrique ? nu * 2 : nu;
    for (let j = 0; j <= nz; j++) {
      const z = zA + ((zB - zA) * j) / nz;
      for (let i = 0; i <= colonnes; i++) {
        const w = i / nu;
        const miroir = symetrique && w > 1;
        s(uMin + (uMax - uMin) * (miroir ? 2 - w : w), z, p);
        pos.push(p.x * (symetrique ? (miroir ? -1 : 1) : cote), p.y, p.z);
      }
    }
    const l = colonnes + 1;
    for (let j = 0; j < nz; j++) for (let i = 0; i < colonnes; i++) {
      const a = base + j * l + i, b = a + 1, c = a + l, d = c + 1;
      // zA > zB et u croissant vers l'axe : la face extérieure est (a, c, b).
      if (cote >= 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (ecart) {
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * ecart, P.getY(i) + N.getY(i) * ecart, P.getZ(i) + N.getZ(i) * ecart);
  }
  return g;
}


const PROFIL_POUPE: ReadonlyArray<readonly [number, number]> = [[0, 0], [.05, .045], [.12, .05], [.17, .01], [.20, -.055], [.32, -.05], [.36, .02], [.42, .085], [.56, .105], [.72, .085], [.86, .03], [1, -.06]];

/** Carrosserie calculée d'après un dessin. */
export function creerForme(d: Dessin) {
  const NEZ = d.nez, POUPE = d.poupe, [bas, flanc, epaule, aile, capot, axe] = d.caisse;
  /** Nez et poupe en arc de cercle vus de dessus. */
  const cintrageCaisse = (x: number, z: number) => {
    const r = Math.min((x / 0.95) ** 2, 1.1);
    return -d.cintrageNez * r * lisser(NEZ - .93, NEZ, z) + d.cintragePoupe * r * lisser(POUPE + .52, POUPE, z);
  };
  const surfaceBas = tendre([bas, flanc], cintrageCaisse);
  const flancTendu = tendre([flanc, epaule], cintrageCaisse);
  const milieu = (d.roues.zAvant + d.roues.zArriere) / 2, demi = (d.roues.zAvant - d.roues.zArriere) / 2;
  /** Flanc creusé entre les ailes, avec une nervure : c'est lui qui accroche les reflets de profil. */
  const surfaceFlanc: Surface = (u, z, cible) => {
    flancTendu(u, z, cible);
    const portes = lisser(milieu - demi * .933, milieu - demi * .341, z) * lisser(milieu + demi * .919, milieu + demi * .4, z), v = borner(u, 0, 1);
    cible.x -= (.012 + .050 * d.creux * portes) * Math.sin(Math.PI * v ** .8) - .016 * portes * Math.exp(-(((v - .80) / .09) ** 2));
    return cible;
  };
  const surfaceDessus = tendre([epaule, aile, capot, axe], cintrageCaisse);
  const surfaceBulle = tendre([...d.bulle.lignes], (x, z) => -d.bulle.cintrage * Math.min((x / 0.65) ** 2, 1.3) * lisser(d.bulle.avant - 1.02, d.bulle.avant, z));

  const bout = (l: Ligne) => l[l.length - 1], [, bx, by] = bout(bas), [, fx, fy] = bout(flanc), [, ex, ey] = bout(epaule);
  /**
   * Poupe sculptée : becquet, gorge lumineuse, bouclier galbé puis retour sous la caisse.
   * a va de -1 à 1 sur la largeur, v de 0 (coffre) à 1 (bas du bouclier).
   */
  const poupe = (a: number, v: number, cible: Vector3) => {
    const r = Math.abs(a), cote = a < 0 ? -1 : 1;
    surfaceDessus(3 * (1 - r), POUPE, cible);
    const pied = by - .115 + .115 * r ** 3, haut = cible.y, y = haut + (pied - haut) * v;
    let i = 0;
    while (i < PROFIL_POUPE.length - 2 && v > PROFIL_POUPE[i + 1][0]) i++;
    const [v0, o0] = PROFIL_POUPE[i], [v1, o1] = PROFIL_POUPE[i + 1];
    const t = lisser(v0, v1, v), relief = (o0 + (o1 - o0) * t) * (1 - r ** 7);
    // Le bord suit exactement la tranche des flancs.
    const bord = y > fy ? ex + (ey - y) / (ey - fy) * (fx - ex + .002) : fx + .002 - (fy - y) / (fy - by) * (fx - bx);
    const x = cible.x / ex * bord;
    return cible.set(x * cote, y, POUPE + cintrageCaisse(x, POUPE) - relief);
  };
  function maillerPoupe(v0: number, v1: number, nv: number): BufferGeometry {
    const pos: number[] = [], idx: number[] = [], n = 64;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= n; i++) {
      poupe((i / n) * 2 - 1, v0 + ((v1 - v0) * j) / nv, p);
      pos.push(p.x, p.y, p.z);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  /** Filet lumineux posé sur la poupe, de a0 à a1, à la hauteur v. */
  function filetPoupe(a0: number, a1: number, v: number, epaisseur: number, montee = 0): BufferGeometry {
    const pos: number[] = [], idx: number[] = [], n = 48;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      poupe(a, v + montee * a * a, p);
      const e = epaisseur * .5 * borner(Math.min(i, n - i) / 4 + .3, 0, 1);
      pos.push(p.x, p.y + e, p.z - .012, p.x, p.y - e, p.z - .012);
    }
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /** Face avant ou arrière : ferme la caisse, avec un léger retrait donnant du relief. */
  function fermer(z: number, retrait: number): BufferGeometry {
    const pos: number[] = [], idx: number[] = [];
    const n = 40;
    const sens = Math.sign(z);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 - 1, a = Math.abs(t), cote = Math.sign(t) || 1;
      // Bord supérieur : de l'axe jusqu'à l'épaule ; bord inférieur : bas de caisse.
      surfaceDessus(3 * (1 - a), z, p);
      const hx = p.x, hy = p.y, hz = p.z;
      surfaceBas(0, z, p);
      const bx = p.x * a, by = p.y;
      const bz = z + cintrageCaisse(bx, z);
      for (let k = 0; k <= 4; k++) {
        const f = k / 4;
        const creux = Math.sin(f * Math.PI) * retrait;
        pos.push((hx + (bx - hx) * f) * cote, hy + (by - hy) * f, hz + (bz - hz) * f - sens * creux);
      }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      const a = i * 5 + k, b = a + 1, c = a + 5, d = c + 1;
      if (sens > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  return { nez: NEZ, poupe: POUPE, roues: d.roues, bulle: d.bulle, surfaceBas, surfaceFlanc, surfaceDessus, surfaceBulle, pointPoupe: poupe, maillerPoupe, filetPoupe, fermer };
}
export type Forme = ReturnType<typeof creerForme>;

/** Bande lumineuse plaquée sur une surface, le long de points (u, z). */
export function bande(s: Surface, chemin: ReadonlyArray<readonly [u: number, z: number]>, largeur: number, cote: number, ecart = 0.008): BufferGeometry {
  const a = new Vector3(), du = new Vector3(), dz = new Vector3(), n = new Vector3(), t = new Vector3(), l = new Vector3();
  const points: Vector3[] = [], normales: Vector3[] = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const f = (i / N) * (chemin.length - 1), k = Math.min(Math.floor(f), chemin.length - 2), r = f - k;
    const u = chemin[k][0] + (chemin[k + 1][0] - chemin[k][0]) * r, z = chemin[k][1] + (chemin[k + 1][1] - chemin[k][1]) * r;
    s(u, z, a);
    s(u + 0.01, z, du).sub(a);
    s(u, z - 0.01, dz).sub(a);
    n.crossVectors(dz, du).normalize();
    points.push(a.clone().addScaledVector(n, ecart));
    normales.push(n.clone());
  }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  points.forEach((q, i) => {
    t.subVectors(points[Math.min(i + 1, N)], points[Math.max(i - 1, 0)]).normalize();
    l.crossVectors(normales[i], t).normalize();
    const e = largeur * 0.5 * borner(Math.min(i, N - i) / 3 + 0.25, 0, 1);
    for (const f of [e, -e]) {
      pos.push((q.x + l.x * f) * cote, q.y + l.y * f, q.z + l.z * f);
      nor.push(normales[i].x * cote, normales[i].y, normales[i].z);
    }
  });
  for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
