// D'où viennent les à-coups ? Chaque image longue est datée, avec le temps passé dans le code du jeu et ce qui tournait à côté.
//   npm run build:essai && node outils/accoups.mjs [sans|pendant|avant] [secondes=20] [tour=5]
//   sans : aucun son ; pendant : musique calculée pendant la course ; avant : musique prête, comme en jeu réel
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const [mode = 'avant', duree = '20', tour = '5', circuit = ''] = process.argv.slice(2);
const serveur = await preview({ build: { outDir: 'dist-essai' }, preview: { port: 0 }, logLevel: 'error' });
const nav = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, protocolTimeout: 120000,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  defaultViewport: { width: 1920, height: 1080 },
});
const garde = setTimeout(async () => { console.log('trop long : arrêt'); await nav.close(); process.exit(1); }, (Number(duree) + 60) * 1000);
try {
  const page = await nav.newPage();
  page.on('pageerror', (e) => console.log('[exception]', e.message));
  await page.goto(`${serveur.resolvedUrls.local[0]}?auto=peloton&ips&qualite=moyenne&tour=${tour}${circuit ? `&circuit=${circuit}` : ''}`);
  await page.waitForFunction('window.jeu', { timeout: 60000 });
  const r = await page.evaluate(async (mode, s) => {
    const j = window.jeu, taches = [], fetes = [];
    if (mode === 'avant') { await Promise.all(j.son.preparer()); j.son.demarrer(); await new Promise((r) => setTimeout(r, 1500)); }
    new PerformanceObserver((l) => l.getEntries().forEach((e) => taches.push([e.startTime, e.duration]))).observe({ type: 'longtask' });
    const t0 = performance.now(), images = [], cout = { maj: 0, dessin: 0 };
    for (const [nom, k] of [['mettreAJour', 'maj'], ['dessiner', 'dessin']]) { const f = j[nom].bind(j); j[nom] = (...a) => { const t = performance.now(); f(...a); cout[k] += performance.now() - t; }; }
    if (mode === 'pendant') j.son.preparer().forEach((p, i) => p.then(() => fetes.push([`couche ${i + 1} prête`, performance.now()])));
    if (mode === 'pendant') j.son.demarrer();
    let a = 0;
    await new Promise((fin) => { const f = (b) => {
      if (a) images.push({ d: b - a, t: b - t0, maj: cout.maj, dessin: cout.dessin, tour: j.course.tour, etape: j.etape });
      cout.maj = cout.dessin = 0; a = b;
      if (b - t0 < s * 1000) requestAnimationFrame(f); else fin();
    }; requestAnimationFrame(f); });
    return { images, taches: taches.map(([t, d]) => [t - t0, d]), fetes: fetes.map(([n, t]) => [n, t - t0]) };
  }, mode, Number(duree));
  const d = r.images.map((x) => x.d).sort((x, y) => x - y), longues = r.images.filter((x) => x.d > 25);
  console.log(`${mode} : ${(1000 * d.length / d.reduce((x, y) => x + y)).toFixed(1)} images/s ; pire ${d.at(-1).toFixed(0)} ms ; ${longues.length} images longues sur ${d.length}`);
  for (const x of longues.sort((p, q) => q.d - p.d).slice(0, 8)) {
    const t = r.taches.find(([a, l]) => a < x.t + 20 && a + l > x.t - x.d - 20);
    console.log(`   ${x.d.toFixed(0)} ms à ${(x.t / 1000).toFixed(2)} s : jeu ${x.maj.toFixed(1)} + dessin ${x.dessin.toFixed(1)} ms${t ? ` ; tâche longue de ${t[1].toFixed(0)} ms` : ''} (tour ${x.tour}, ${x.etape})`);
  }
  if (r.fetes.length) console.log('   ' + r.fetes.map(([n, t]) => `${n} à ${(t / 1000).toFixed(2)} s`).join(', '));
} finally { clearTimeout(garde); await nav.close(); await serveur.close(); }
process.exit(0);
