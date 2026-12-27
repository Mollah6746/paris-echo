// Qualité automatique : on ralentit le processeur et on regarde le jeu s'adapter, seconde par seconde.
//   npm run build:essai && node outils/cadence.mjs [ralentissement=1] [secondes=20] [tour=5] [circuit]
// Le ralentissement ne touche que le processeur : c'est une indication, pas une mesure sur batterie.
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const [frein = '1', duree = '20', tour = '5', circuit = ''] = process.argv.slice(2);
const serveur = await preview({ build: { outDir: 'dist-essai' }, preview: { port: 0 }, logLevel: 'error' });
const nav = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, protocolTimeout: 120000,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling'],
  defaultViewport: { width: 1920, height: 1080 },
});
try {
  const page = await nav.newPage();
  page.on('pageerror', (e) => console.log('[exception]', e.message));
  await page.goto(`${serveur.resolvedUrls.local[0]}?auto=peloton&ips&tour=${tour}${circuit && `&circuit=${circuit}`}`);
  await page.waitForFunction(() => document.getElementById('ips')?.textContent, { timeout: 60000 });
  await page.emulateCPUThrottling(Number(frein));
  for (let i = 0; i < Number(duree) / 2; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    console.log(`${String(2 * i + 2).padStart(3)} s |`, await page.$eval('#ips', (e) => e.textContent));
  }
} finally { await nav.close(); await serveur.close(); }
process.exit(0);
