// Course complète en temps réel, version compilée : cadence de chaque tour, puis écran de fin et Rejouer.
//   npm run build:essai && node outils/course.mjs [auto|peloton] [qualite|adaptee] [premier tour] [circuit]    (peloton : les 4 échos restent à l'écran)
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const [mode = 'peloton', qualite = 'moyenne', premier = '1', circuit] = process.argv.slice(2);
const serveur = await preview({ build: { outDir: 'dist-essai' }, preview: { port: 0 }, logLevel: 'error' });
const nav = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, protocolTimeout: 400000,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1920, height: 1080 },
});
const erreurs = [];
try {
  const page = await nav.newPage();
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) erreurs.push(m.text().slice(0, 300)); });
  await page.goto(`${serveur.resolvedUrls.local[0]}?auto=${mode}&ips&tour=${premier}${qualite === 'adaptee' ? '' : `&qualite=${qualite}`}${circuit ? `&circuit=${circuit}` : ''}`);
  await page.waitForSelector('canvas');
  await page.waitForFunction('window.jeu', { timeout: 60000 });
  await page.evaluate(() => window.jeu.son.demarrer()); // le coût du son compte aussi
  const r = await page.evaluate(() => new Promise((fin) => {
    const tours = {}, tour = document.getElementById('tour'), ips = document.getElementById('ips'), ecran = document.getElementById('fin');
    let a = 0;
    const f = (b) => {
      const t = (tours[document.body.dataset.etape === 'course' ? `tour ${tour.textContent}` : document.body.dataset.etape] ??= { d: [], etat: '', min: 999 });
      if (a) t.d.push(b - a);
      t.etat = ips.textContent;
      t.min = Math.min(t.min, Math.round(window.jeu.rendu.echelle * window.jeu.rendu.qualite.densitePixelsMax * 100));
      a = b;
      if (ecran.hidden) requestAnimationFrame(f); else fin(tours);
    };
    requestAnimationFrame(f);
  }));
  for (const [nom, { d, etat, min }] of Object.entries(r)) {
    const s = d.sort((x, y) => x - y), somme = s.reduce((x, y) => x + y);
    console.log(`${nom} : ${(1000 * s.length / somme).toFixed(1)} images/s ; 99e centile ${s[Math.floor(s.length * .99)].toFixed(1)}, pire ${s.at(-1).toFixed(1)} ms ; ${s.filter((x) => x > 25).length} images longues sur ${s.length} ; définition mini ${min} % | ${etat}`);
  }
  console.log(await page.$eval('#fin', (e) => e.innerText.replace(/\s+/g, ' ')));
  await page.click('#rejouer');
  await new Promise((x) => setTimeout(x, 800));
  console.log('après Rejouer :', await page.evaluate(() => `tour ${document.getElementById('tour').textContent}, chrono ${document.getElementById('chrono').textContent}, écran de fin ${document.getElementById('fin').hidden ? 'fermé' : 'ouvert'}`));
} finally { await nav.close(); await serveur.close(); }
console.log('erreurs :', JSON.stringify(erreurs));
process.exit(erreurs.length ? 1 : 0);
