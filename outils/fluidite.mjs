// Conduite réelle en temps réel, version compilée : cadence, à-coups et leur cause.
//   npm run build:essai && node outils/fluidite.mjs [secondes] [qualite]
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const [duree = '20', qualite = 'moyenne'] = process.argv.slice(2);
const serveur = await preview({ build: { outDir: 'dist-essai' }, preview: { port: 0 }, logLevel: 'error' });
const nav = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1920, height: 1080 },
});
try {
  const page = await nav.newPage();
  page.on('pageerror', (e) => console.log('[exception]', e.message));
  await page.goto(`${serveur.resolvedUrls.local[0]}?auto&ips&qualite=${qualite}`);
  await page.waitForSelector('canvas');
  const r = await page.evaluate((s) => new Promise((fin) => {
    const t = [], longues = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => longues.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
    let a = 0; const debut = performance.now();
    const f = (b) => {
      if (a) t.push([b - a, Math.round(b - debut)]);
      a = b;
      if (b - debut < s * 1000) requestAnimationFrame(f);
      else fin({ t, longues, debut: Math.round(debut), etat: document.getElementById('ips').textContent });
    };
    requestAnimationFrame(f);
  }), Number(duree));
  const d = r.t.map((x) => x[0]).sort((x, y) => x - y), q = (p) => d[Math.floor(d.length * p)].toFixed(1);
  console.log(`${qualite} : ${(1000 / (d.reduce((x, y) => x + y) / d.length)).toFixed(1)} images/s ; médiane ${q(.5)}, 99e centile ${q(.99)}, pire ${d.at(-1).toFixed(1)} ms ; ${d.filter((x) => x > 25).length} images sautées sur ${d.length}`);
  console.log('à-coups > 30 ms [durée, instant] :', JSON.stringify(r.t.filter((x) => x[0] > 30).map((x) => [Math.round(x[0]), x[1]])));
  console.log('tâches longues [instant, durée] :', JSON.stringify(r.longues), 'mesure commencée à', r.debut, '|', r.etat);
} finally { await nav.close(); await serveur.close(); }
process.exit(0);
