import { BufferGeometry, Color, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, type Material, type Matrix4 } from 'three';

/** Donne une couleur (et une lumière propre) à une pièce, prête à être fusionnée avec d'autres. */
export function colorer(g: BufferGeometry, couleur: number, emis = 0, garderUv = false): BufferGeometry {
  const s = g.index ? g.toNonIndexed() : g, n = s.attributes.position.count, c = new Color(couleur);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  s.setAttribute('color', new Float32BufferAttribute(col, 3));
  s.setAttribute('emis', new Float32BufferAttribute(new Float32Array(n).fill(emis), 1));
  // uv.x négatif : « pas de texture » pour le matériau de feuillage.
  if (!garderUv) s.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n * 2).fill(-1), 2));
  return s;
}

/**
 * Répartit des instances par quartiers de 120 m : la carte graphique ignore ceux qui sont hors champ.
 * `attribut` : valeurs supplémentaires par instance, découpées de la même façon.
 */
export function instancier(geo: BufferGeometry, mat: Material, matrices: Matrix4[], options: { portee?: number; couleurs?: Color[]; attribut?: { nom: string; taille: number; valeurs: number[] } } = {}): Group {
  const quartiers = new Map<string, number[]>(), g = new Group();
  matrices.forEach((m, i) => {
    const cle = `${Math.floor(m.elements[12] / 120)},${Math.floor(m.elements[14] / 120)}`;
    const l = quartiers.get(cle);
    if (l) l.push(i); else quartiers.set(cle, [i]);
  });
  const { couleurs, attribut } = options;
  for (const indices of quartiers.values()) {
    let forme = geo;
    if (attribut) {
      forme = geo.clone();
      forme.setAttribute(attribut.nom, new InstancedBufferAttribute(new Float32Array(indices.flatMap((i) => attribut.valeurs.slice(i * attribut.taille, (i + 1) * attribut.taille))), attribut.taille));
    }
    const m = new InstancedMesh(forme, mat, indices.length);
    indices.forEach((i, k) => {
      m.setMatrixAt(k, matrices[i]);
      if (couleurs) m.setColorAt(k, couleurs[i]);
    });
    m.computeBoundingSphere();
    m.matrixAutoUpdate = false;
    m.userData.portee = options.portee;
    g.add(m);
  }
  return g;
}
