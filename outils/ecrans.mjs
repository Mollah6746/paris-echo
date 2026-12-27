// Captures des écrans sur ordinateur et téléphone (debout, le jeu demande de le tourner) : accueil, réglages, conduite au doigt, pause, résultats, partage, statistiques, garage, photo.
//   node outils/ecrans.mjs [pc|couche|debout ...]     (sans argument : tout)
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const ECRANS = { pc: { width: 1920, height: 1080 }, couche: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, debout: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const demandes = process.argv.slice(2), noms = Object.keys(ECRANS).filter((e) => !demandes.length || demandes.includes(e));
mkdirSync('captures', { recursive: true });
const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let echec = false;
try {
  for (const nom of noms) {
    const debut = Date.now(), c = await nav.createBrowserContext(), p = await c.newPage();
    p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) { echec = true; console.log(nom, m.type(), m.text().slice(0, 600)); } });
    p.on('pageerror', (e) => { echec = true; console.log(nom, 'exception', e.message); });
    await p.setViewport(ECRANS[nom]);
    await p.goto(`${serveur.resolvedUrls.local[0]}?manuel&qualite=moyenne`);
    await p.waitForFunction('window.jeu?.voiture', { timeout: 40000 });
    const prendre = async (n, attente = 900) => {
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.jeu.dessiner(0); requestAnimationFrame(r); })));
      await new Promise((r) => setTimeout(r, attente));
      await p.screenshot({ path: `captures/ecran-${nom}-${n}.png` });
      // Rien ne doit dépasser de l'écran ni se recouvrir au point d'être coupé
      const hors = await p.evaluate(() => [...document.querySelectorAll('button, h1, strong, dd, dt, output, label')].filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!r.width || s.visibility === 'hidden' || e.closest('#tableau')) return false; for (let x = e; x; x = x.parentElement) if (+getComputedStyle(x).opacity === 0) return false; const zone = e.id !== 'fermer-garage' && e.closest('dialog, #fin, #pause, #garage, #photo-panneau'); return r.left < -1 || r.right > innerWidth + 1 || (!zone && (r.top < -1 || r.bottom > innerHeight + 1)); }).map((e) => e.id || e.textContent.slice(0, 30)));
      if (hors.length) { echec = true; console.log(nom, n, 'dépasse :', hors.join(', ')); }
    };
    if (nom === 'debout') { await p.evaluate(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = 2500; } }); await prendre('tourner'); console.log(nom, 'ok'); await c.close(); continue; }
    await p.evaluate(() => window.jeu.avancer(2));
    await prendre('accueil');
    if (nom !== 'pc') { await p.evaluate(() => document.getElementById('ouvrir-reglages').click()); await prendre('reglages'); await p.evaluate(() => document.getElementById('reglages').close()); }
    // Un temps reçu par un lien
    await p.evaluate(() => { location.hash = '#temps=montmartre.pave.mfs-m8w-lzy-m2g-lx0.Nora'; });
    await new Promise((r) => setTimeout(r, 200));
    await prendre('invitation');
    await p.evaluate(() => document.getElementById('ignorer').click());
    await p.evaluate(() => { document.getElementById('jour').click(); return new Promise((r) => setTimeout(r, 1500)); });
    await p.evaluate(() => { const j = window.jeu; j.passerA('course'); j.automatique = true; j.demo.prudent = true; for (let i = 0; i < 60 * 260 && !(j.course.tour === 4 && j.course.temps > 9); i++) j.mettreAJour(1 / 60); });
    await prendre('course');
    if (nom !== 'pc') {
      // Pouce gauche posé près du joystick, puis glissé ; pouce droit sur le drift
      const geste = (type, x, y, id) => p.evaluate((t, X, Y, i) => document.getElementById('tactile').dispatchEvent(new PointerEvent(t, { clientX: X, clientY: Y, pointerId: i, pointerType: 'touch', bubbles: true })), type, x, y, id);
      const [x, y] = await p.evaluate(() => { const r = document.getElementById('joystick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await geste('pointerdown', x, y, 11); await geste('pointermove', x - 46, y + 6, 11);
      await prendre('gauche');
      const [dx, dy] = await p.evaluate(() => { const r = document.querySelector('[data-action=drift]').getBoundingClientRect(); return [r.x + 40, r.y + 40]; });
      await geste('pointermove', x + 46, y - 8, 11); await geste('pointerdown', dx, dy, 12);
      await prendre('droite');
      await p.evaluate(() => dispatchEvent(new Event('blur')));
    }
    await p.evaluate(() => { document.getElementById('pause').hidden = false; });
    await prendre('pause');
    await p.evaluate(() => { document.getElementById('pause').hidden = true; const j = window.jeu; j.demo.prudent = false; for (let i = 0; i < 60 * 260 && j.etape !== 'resultats'; i++) { j.mettreAJour(1 / 60); if (j.etape === 'replay') j.passerA('resultats'); } j.avancer(3); });
    await prendre('resultats');
    await p.evaluate(() => document.getElementById('partager').click());
    await prendre('partage');
    await p.evaluate(() => { document.getElementById('partage').close(); document.getElementById('menu').click(); window.jeu.automatique = false; window.jeu.avancer(1); document.getElementById('ouvrir-stats').click(); });
    await prendre('statistiques');
    await p.evaluate(() => { document.getElementById('statistiques').close(); document.getElementById('ouvrir-garage').click(); window.jeu.avancer(1); });
    await prendre('garage');
    await p.evaluate(() => { document.getElementById('fermer-garage').click(); const j = window.jeu; j.passerA('course'); j.automatique = true; j.avancer(4); window.photo.ouvrir(() => {}); window.photo.dessiner(); });
    await prendre('photo');
    console.log(nom, 'ok', Math.round((Date.now() - debut) / 1000), 's');
    await c.close();
  }
} finally { await nav.close(); await serveur.close(); }
process.exit(echec ? 1 : 0);
