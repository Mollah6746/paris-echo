import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { hasard } from '../coeur/maths';

/** Bruit fractal répétable, valeurs de 0 à 1. */
export function bruit(taille: number, cellules: number, octaves: number, graine: number): Float32Array {
  const r = hasard(graine), sortie = new Float32Array(taille * taille);
  let amp = 1, total = 0;
  for (let o = 0, c = cellules; o < octaves; o++, c *= 2, amp *= 0.5) {
    const g = Float32Array.from({ length: c * c }, r);
    for (let y = 0; y < taille; y++) for (let x = 0; x < taille; x++) {
      const fx = (x / taille) * c, fy = (y / taille) * c;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = (x0 + 1) % c, y1 = (y0 + 1) % c;
      let tx = fx - x0, ty = fy - y0;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = g[y0 * c + x0] * (1 - tx) + g[y0 * c + x1] * tx, b = g[y1 * c + x0] * (1 - tx) + g[y1 * c + x1] * tx;
      sortie[y * taille + x] += (a * (1 - ty) + b * ty) * amp;
    }
    total += amp;
  }
  return sortie.map((v) => v / total);
}

function depuis(taille: number, peindre: (d: Uint8ClampedArray) => void, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = taille;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(taille, taille);
  peindre(img.data);
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
}

/** Grain de l'enrobé en relief (rouge/vert = normale). */
export function normaleBitume(anisotropie: number) {
  const n = 512, h = bruit(n, 64, 3, 11);
  const t = depuis(n, (d) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      d[i * 4] = 128 - dx * 420; d[i * 4 + 1] = 128 - dy * 420; d[i * 4 + 2] = 255; d[i * 4 + 3] = 255;
    }
  });
  t.anisotropy = anisotropie;
  return t;
}

/** Grandes nappes d'humidité : clair = flaque. */
export function carteFlaques(anisotropie: number) {
  const n = 256, h = bruit(n, 5, 5, 4);
  const t = depuis(n, (d) => {
    for (let i = 0; i < n * n; i++) { const v = h[i] * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  });
  t.anisotropy = anisotropie;
  return t;
}

/** Bouffée de fumée douce (alpha dans le rouge). */
export function bouffee() {
  const n = 128, h = bruit(n, 6, 4, 23);
  return depuis(n, (d) => {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, r = Math.hypot(x / n - 0.5, y / n - 0.5) * 2;
      const v = Math.max(0, 1 - r) ** 1.2 * Math.max(0, h[i] * 2.4 - 0.55);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, v * 255); d[i * 4 + 3] = 255;
    }
  });
}
