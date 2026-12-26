import { InstancedBufferAttribute, DynamicDrawUsage, Group, InstancedMesh, type BufferGeometry, type Color, type Material, type Matrix4, type PerspectiveCamera } from 'three';

interface Options {
  /** Au-delà, l'objet n'est pas dessiné. */
  portee?: number;
  /** Rayon de l'objet, pour ne pas l'effacer au bord de l'image. */
  rayon?: number;
  couleurs?: Color[];
  attribut?: { nom: string; taille: number; valeurs: number[] };
  /** Modèle allégé, à partir de cette distance. */
  loin?: { geo: BufferGeometry; distance: number };
}

/** Objets qui s'adaptent à la qualité choisie. */
export const DETAIL = { portee: 1, loin: 1 };

/**
 * Objets semés le long de la piste. À chaque image, on ne garde que ceux que la caméra voit,
 * du plus proche au plus lointain : un envoi à la carte graphique par modèle, au lieu d'un par quartier.
 */
export class Semis {
  readonly groupe = new Group();
  private readonly calques: { m: InstancedMesh; a?: InstancedBufferAttribute }[] = [];
  private readonly n: number;
  private readonly matrices: Float32Array;
  private readonly teintes?: Float32Array;
  private readonly d: Float32Array;
  private readonly vus: number[] = [];

  constructor(geo: BufferGeometry, mat: Material, matrices: Matrix4[], private readonly o: Options = {}) {
    const n = this.n = matrices.length;
    this.matrices = new Float32Array(n * 16);
    this.d = new Float32Array(n);
    matrices.forEach((m, i) => m.toArray(this.matrices, i * 16));
    if (o.couleurs) { this.teintes = new Float32Array(n * 3); o.couleurs.forEach((c, i) => c.toArray(this.teintes!, i * 3)); }
    for (const g of o.loin ? [geo, o.loin.geo] : [geo]) {
      const m = new InstancedMesh(g, mat, n);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      if (o.couleurs) { m.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceColor.setUsage(DynamicDrawUsage); }
      let a: InstancedBufferAttribute | undefined;
      if (o.attribut) {
        a = new InstancedBufferAttribute(new Float32Array(n * o.attribut.taille), o.attribut.taille).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
        g.setAttribute(o.attribut.nom, a);
      }
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      this.groupe.add(m);
      this.calques.push({ m, a });
    }
  }

  /** `fx, fz` : direction de la caméra au sol ; `k` : demi-ouverture horizontale (tangente). */
  mettreAJour(camera: PerspectiveCamera, fx: number, fz: number, k: number) {
    const { o, d, vus, matrices: M } = this, r = o.rayon ?? 4, portee = (o.portee ?? 1e4) * DETAIL.portee + r, cx = camera.position.x, cz = camera.position.z;
    const marge = r * Math.sqrt(1 + k * k) + 1.5;
    vus.length = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = M[i * 16 + 12] - cx, dz = M[i * 16 + 14] - cz, av = dx * fx + dz * fz;
      if (av < -r || Math.abs(dx * fz - dz * fx) > Math.max(av, 0) * k + marge) continue;
      const q = dx * dx + dz * dz;
      if (q > portee * portee) continue;
      d[i] = q;
      vus.push(i);
    }
    vus.sort((a, b) => d[a] - d[b]);
    const seuil = o.loin ? (o.loin.distance * DETAIL.loin) ** 2 : Infinity;
    let debut = 0;
    for (const { m, a } of this.calques) {
      let n = 0;
      const mat = m.instanceMatrix.array as Float32Array, col = m.instanceColor?.array as Float32Array | undefined;
      const dernier = m === this.calques[this.calques.length - 1].m;
      for (; debut < vus.length && (dernier || d[vus[debut]] < seuil); debut++, n++) {
        const i = vus[debut];
        for (let j = 0; j < 16; j++) mat[n * 16 + j] = M[i * 16 + j];
        if (col) for (let j = 0; j < 3; j++) col[n * 3 + j] = this.teintes![i * 3 + j];
        if (a) for (let j = 0; j < a.itemSize; j++) a.array[n * a.itemSize + j] = o.attribut!.valeurs[i * a.itemSize + j];
      }
      m.count = n;
      m.visible = n > 0;
      if (!n) continue;
      const envoyer = (b: InstancedBufferAttribute) => { b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; };
      envoyer(m.instanceMatrix);
      if (m.instanceColor) envoyer(m.instanceColor);
      if (a) envoyer(a);
    }
  }
}
