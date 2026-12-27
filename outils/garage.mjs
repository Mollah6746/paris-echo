// Captures du garage, des trois voitures en ville et de leurs échos :
//   node outils/garage.mjs [garage|ville|photo ...]     (sans argument : tout)
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const parties = process.argv.slice(2), veut = (p) => !parties.length || parties.includes(p), VOITURES = ['nocturne', 'sillage', 'pave'];
mkdirSync('captures', { recursive: true });
const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1920, height: 1080 } });
let echec = false;
try {
  const p = await nav.newPage();
  p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) { echec = true; console.log(m.type(), m.text().slice(0, 900)); } });
  p.on('pageerror', (e) => { echec = true; console.log('exception', e.message); });
  await p.goto(`${serveur.resolvedUrls.local[0]}?manuel&qualite=moyenne`);
  await p.waitForFunction('window.jeu?.voiture', { timeout: 40000 });
  const prendre = async (nom) => { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.jeu.dessiner(0); requestAnimationFrame(r); }))); await new Promise((r) => setTimeout(r, 450)); await p.screenshot({ path: `captures/${nom}.png` }); console.log(nom); };
  if (veut('garage')) {
    await p.evaluate(() => document.getElementById('ouvrir-garage').click());
    for (const v of VOITURES) {
      const ms = await p.evaluate((x) => { const j = window.jeu, t = performance.now(); [...document.querySelectorAll('#modeles button')][['nocturne', 'sillage', 'pave'].indexOf(x)].click(); j.mettreAJour(1 / 60); j.dessiner(0); j.rendu.gl.getContext().finish(); const d = performance.now() - t; j.avancer(1.6); return d; }, v);
      console.log('changement', ms.toFixed(0), 'ms');
      await prendre(`garage-${v}`);
      await p.evaluate(() => { window.jeu.tournerGarage(330, 40); window.jeu.avancer(.8); });
      await prendre(`garage-${v}-arriere`);
    }
    await p.evaluate(() => document.getElementById('fermer-garage').click());
  }
  if (veut('ville')) for (const v of VOITURES) {
    await p.evaluate((x) => { const j = window.jeu; j.entrerGarage(); j.personnaliser(x); j.sortirGarage(); j.passerA('course'); j.automatique = true; j.demo.prudent = true; for (let i = 0; i < 60 * 200 && j.course.tour < 4; i++) j.mettreAJour(1 / 60); j.avancer(9); }, v);
    await prendre(`ville-${v}`);
    await p.evaluate(() => { const j = window.jeu; j.automatique = false; window.photo.ouvrir(() => {}); window.photo.dessiner(); });
    await prendre(`photo-${v}`);
    await p.evaluate(() => { document.querySelectorAll('#photo-angles button')[1].click(); document.body.classList.add('sans-panneau'); window.photo.dessiner(); });
    await prendre(`photo-${v}-avant`);
    await p.evaluate(() => window.photo.fermer());
  }
} finally { await nav.close(); await serveur.close(); }
process.exit(echec ? 1 : 0);
