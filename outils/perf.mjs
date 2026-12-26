// Mesure le temps par image (calcul + GPU) : node outils/perf.mjs [largeur] [hauteur]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const [l = 1920, h = 1080] = process.argv.slice(2).map(Number);
const serveur = await createServer({ server: { port: 0 }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: l, height: h },
});
try {
  const page = await nav.newPage();
  await page.goto(`${serveur.resolvedUrls.local[0]}?manuel&auto`);
  await page.waitForFunction('window.jeu', { timeout: 20000 });
  const r = await page.evaluate(() => {
    const j = window.jeu, gl = j.rendu.gl.getContext(), px = new Uint8Array(4), t = [];
    // La médiane seule trompe (le GPU peut mettre des images en file) : le débit moyen fait foi.
    const image = () => { j.mettreAJour(1 / 60); j.dessiner(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let i = 0; i < 40; i++) image();
    const debut = performance.now();
    for (let i = 0; i < 300; i++) { const a = performance.now(); image(); t.push(performance.now() - a); }
    const moyenne = (performance.now() - debut) / 300;
    let calcul = performance.now();
    j.avancer(5);
    calcul = (performance.now() - calcul) / 300;
    t.sort((a, b) => a - b);
    return { moyenne, mediane: t[150], p95: t[285], calcul };
  });
  console.log(`${l}x${h} : moyenne ${r.moyenne.toFixed(1)} ms (${(1000 / r.moyenne).toFixed(0)} i/s), médiane ${r.mediane.toFixed(1)} ms, 95e centile ${r.p95.toFixed(1)} ms, dont calcul ${r.calcul.toFixed(2)} ms`);
} finally { await nav.close(); await serveur.close(); }
