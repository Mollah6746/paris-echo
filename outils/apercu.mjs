// Images publiées : aperçu du lien (1200x630), icône et captures du README, à partir de celles d'outils/captures.mjs.
//   node outils/captures.mjs tour5 && node outils/captures.mjs --circuit=montmartre t15 && node outils/captures.mjs --circuit=peripherique t12 && node outils/captures.mjs --circuit=tour-eiffel t3 affiche
//   node outils/apercu.mjs
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const image = (n) => `data:image/png;base64,${readFileSync(`captures/${n}.png`).toString('base64')}`;
const nav = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true });
mkdirSync('docs', { recursive: true });
try {
  const page = await nav.newPage();
  const prendre = async (chemin, width, height, corps, quality) => {
    await page.setViewport({ width, height });
    await page.setContent(`<style>*{margin:0}body{width:${width}px;height:${height}px;overflow:hidden;position:relative;background:#060b1f;font-family:Bahnschrift,'DIN Alternate',sans-serif;color:#fff}</style>${corps}`);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await page.screenshot({ path: chemin, ...(quality ? { type: 'jpeg', quality } : {}) });
    console.log(chemin, `${Math.round(statSync(chemin).size / 1024)} Ko`);
  };
  // Le cadre garde la voiture, les échos et la tour entière
  const L = 1700, k = 1200 / L, X = 150, Y = 118;
  const nom = [['#3dff7a', 4], ['#ffa02e', 3], ['#ff2a9d', 2], ['#ff1a1a', 1], ['#fff', 0]].map(([c, n]) => `<span style="position:absolute;color:${c};transform:translate(${n * 3.2}px,${n * -5.2}px)">Paris Écho</span>`).join('');
  await prendre('public/apercu.jpg', 1200, 630, `<img src="${image('tour-eiffel-affiche')}" style="position:absolute;width:${1920 * k}px;left:${-X * k}px;top:${-Y * k}px;filter:brightness(1.2)">
    <div style="position:absolute;inset:0;background:linear-gradient(#060b1fb0,#060b1f00 46%)"></div>
    <div style="position:absolute;left:56px;top:58px;font:italic 600 112px/1 Bahnschrift,sans-serif;letter-spacing:-.03em;white-space:nowrap">${nom}</div>
    <p style="position:absolute;left:60px;top:182px;font:500 33px/1.25 Bahnschrift,sans-serif;text-shadow:0 0 14px #060b1f,0 0 4px #060b1f">Chaque tour bouclé<br>revient courir contre vous</p>`, 86);
  const traits = [['#3dff7a', 118], ['#ff2a9d', 84], ['#ff1a1a', 50], ['#19e3ff', 16]].map(([c, x]) => `<path d="M${x} 138 L${x + 32} 42 H${x + 58} L${x + 26} 138z" fill="${c}"/>`).join('');
  await prendre('public/icone.png', 180, 180, `<svg width="180" height="180">${traits}</svg>`);
  // Icônes de l'écran d'accueil : le même dessin, plus grand
  for (const t of [192, 512]) await prendre(`public/icone-${t}.png`, t, t, `<svg width="${t}" height="${t}" viewBox="0 0 180 180">${traits}</svg>`);
  for (const [nomFichier, capture] of [['quais', 'tour5'], ['montmartre', 'montmartre-t15'], ['peripherique', 'peripherique-t12'], ['tour-eiffel', 'tour-eiffel-t3']]) await prendre(`docs/${nomFichier}.jpg`, 1280, 720, `<img src="${image(capture)}" style="width:1280px">`, 84);
} finally { await nav.close(); }
