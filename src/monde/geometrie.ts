import { BufferGeometry, Color, Float32BufferAttribute } from 'three';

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
