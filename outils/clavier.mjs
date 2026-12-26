// Essai au clavier, dans la vraie boucle du jeu : départ, nitro, replacement, marche arrière, pause, recommencer.
//   node outils/clavier.mjs
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'], defaultViewport: { width: 1280, height: 720 } });
let echecs = 0;
const verifier = (nom, ok, detail) => { if (!ok) echecs++; console.log(ok ? 'ok   ' : 'ÉCHEC', nom, '|', JSON.stringify(detail)); };
try {
  const p = await nav.newPage(), erreurs = [], attendre = (ms) => new Promise((r) => setTimeout(r, ms)), clavier = p.keyboard;
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => ['error', 'warn'].includes(m.type()) && erreurs.push(m.text().slice(0, 300)));
  await p.goto(`${serveur.resolvedUrls.local[0]}?ips&qualite=basse`);
  await p.waitForFunction(() => document.getElementById('ips').textContent, { timeout: 40000 });
  const lire = () => p.evaluate(() => {
    const t = (i) => document.getElementById(i).textContent;
    return { tour: t('tour'), chrono: parseFloat(t('chrono').replace(',', '.')), vitesse: +t('vitesse'), pause: !document.getElementById('pause').hidden, contresens: document.getElementById('contresens').classList.contains('visible') };
  });
  let e = await lire();
  verifier('à l’arrêt avant le départ', e.vitesse === 0 && e.chrono === 0, e);
  await clavier.down('KeyW'); await attendre(4500); e = await lire();
  verifier('accélère et lance le chrono sur la ligne', e.vitesse > 100 && e.chrono > 0, e);
  await clavier.down('ShiftLeft'); await attendre(400); await clavier.up('ShiftLeft'); await clavier.up('KeyW');
  await clavier.press('KeyR'); await attendre(300); e = await lire();
  verifier('R replace la voiture à l’arrêt', e.vitesse < 5, e);
  await clavier.down('KeyS'); await attendre(2500); e = await lire(); await clavier.up('KeyS');
  verifier('la marche arrière signale le contresens', e.contresens, e);
  await clavier.press('Escape'); await attendre(300); const a = await lire(); await attendre(500); e = await lire();
  verifier('la pause fige le chrono', e.pause && e.chrono === a.chrono, e);
  await p.click('#recommencer'); await attendre(300); e = await lire();
  verifier('Recommencer remet tout à zéro', !e.pause && e.chrono === 0 && e.tour === '1/5', e);
  verifier('aucune erreur dans la console', !erreurs.length, erreurs);
} finally { await nav.close(); await serveur.close(); }
process.exit(echecs ? 1 : 0);
