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
  t.flipY = false; // même orientation que humidite()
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

/** Même nappe que le shader de route : sert à savoir si une roue passe dans une flaque. */
let nappes: Float32Array | null = null;
export function humidite(x: number, z: number) {
  nappes ??= bruit(256, 5, 5, 4);
  const lire = (u: number, v: number) => nappes![((Math.floor(v * 256) % 256) + 256) % 256 * 256 + ((Math.floor(u * 256) % 256) + 256) % 256];
  return lire(x * .021, z * .021) * .65 + lire(z * .067, x * .067) * .35;
}

const NEON = { ambre: '#ffb45e', cyan: '#3fe6ff', magenta: '#ff4fb0' };
/** Commerces inventés. `genre` choisit l'intérieur : 0 café, 1 étagères, 2 cinéma. */
export const COMMERCES = [
  { nom: 'Café du Halo', teinte: 'ambre', genre: 0, police: 'italic 700 74px Georgia, serif' },
  { nom: 'Boulangerie Minuit', teinte: 'ambre', genre: 1, police: '700 54px Georgia, serif' },
  { nom: 'CINÉMA MIRADOR', teinte: 'magenta', genre: 2, police: '700 62px Bahnschrift, Arial Narrow, sans-serif' },
  { nom: 'Bar Azur', teinte: 'cyan', genre: 0, police: 'italic 700 80px Georgia, serif' },
  { nom: 'Librairie Encre & Pluie', teinte: 'ambre', genre: 1, police: '700 46px Georgia, serif' },
  { nom: 'Fleurs de Nuit', teinte: 'magenta', genre: 1, police: 'italic 700 66px Georgia, serif' },
  { nom: 'HÔTEL DES ÉCHOS', teinte: 'cyan', genre: 0, police: '700 56px Bahnschrift, Arial Narrow, sans-serif' },
  { nom: 'Brasserie du Quai Neuf', teinte: 'ambre', genre: 0, police: '700 46px Georgia, serif' },
  { nom: 'DISQUES SATELLITE', teinte: 'cyan', genre: 1, police: '700 52px Bahnschrift, Arial Narrow, sans-serif' },
  { nom: 'Pâtisserie Sucre Bleu', teinte: 'magenta', genre: 1, police: 'italic 700 50px Georgia, serif' },
  { nom: 'Bistrot du Reflet', teinte: 'ambre', genre: 0, police: 'italic 700 58px Georgia, serif' },
  { nom: 'Épicerie de Lune', teinte: 'cyan', genre: 1, police: '700 56px Georgia, serif' },
] as const;
export const DRAPEAUX = [
  { nom: 'CAFÉ', teinte: 'ambre' }, { nom: 'PAIN', teinte: 'ambre' }, { nom: 'CINÉMA', teinte: 'magenta' }, { nom: 'BAR', teinte: 'cyan' },
  { nom: 'LIVRES', teinte: 'ambre' }, { nom: 'FLEURS', teinte: 'magenta' }, { nom: 'HÔTEL', teinte: 'cyan' }, { nom: 'DISQUES', teinte: 'cyan' },
] as const;

function dessinerNeon(ctx: CanvasRenderingContext2D, texte: string, couleur: string, x: number, y: number, max: number) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = couleur; ctx.shadowBlur = 16;
  ctx.fillStyle = couleur;
  ctx.fillText(texte, x, y, max);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = .55; ctx.fillStyle = '#ffffff'; ctx.fillText(texte, x, y, max); ctx.globalAlpha = 1;
}

/** Bandeaux de devanture : 2 colonnes x 6 lignes de 512 x 128. */
export function atlasEnseignes(anisotropie: number) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
  COMMERCES.forEach((e, i) => {
    ctx.font = e.police;
    dessinerNeon(ctx, e.nom, NEON[e.teinte], 256 + (i % 2) * 512, 64 + Math.floor(i / 2) * 128, 470);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = anisotropie;
  return t;
}

/** Enseignes perpendiculaires : 8 colonnes de 128 x 512. */
export function atlasDrapeaux(anisotropie: number) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, 1024, 512);
  DRAPEAUX.forEach((e, i) => {
    const x = i * 128 + 64, k = NEON[e.teinte];
    ctx.strokeStyle = k; ctx.lineWidth = 5; ctx.shadowColor = k; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.roundRect(i * 128 + 14, 14, 100, 484, 26); ctx.stroke();
    const h = 440 / e.nom.length;
    ctx.font = `700 ${Math.min(78, h * .98)}px Bahnschrift, Arial Narrow, sans-serif`;
    [...e.nom].forEach((l, j) => dessinerNeon(ctx, l, k, x, 40 + h * (j + .5), 80));
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = anisotropie;
  return t;
}

/** Bouquet de feuilles de platane, détouré. */
export function feuillage() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!, r = hasard(31);
  for (let i = 0; i < 330; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 104 * (.75 + .25 * Math.sin(a * 5)), t = 6 + r() * 8;
    const v = 60 + r() * 120;
    ctx.fillStyle = `rgb(${v}, ${v * .98}, ${v * .56})`;
    ctx.save(); ctx.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); ctx.rotate(r() * 6.283);
    ctx.beginPath(); ctx.ellipse(0, 0, t, t * .55, 0, 0, 6.283); ctx.fill(); ctx.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
