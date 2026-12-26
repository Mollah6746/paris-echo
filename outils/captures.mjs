// Captures reproductibles : node outils/captures.mjs [vue ...] ; sans argument, toutes les vues.
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
/** t : secondes simulées ; cam : [côté, hauteur, avant] et cible, dans le repère de la voiture. */
const VUES = {
  'avant': { t: 0, cam: [3.1, 1.15, 5.0], cible: [0, .5, .3], champ: 38 },
  'profil': { t: 0, cam: [6.6, .95, .1], cible: [0, .58, 0], champ: 40 },
  'arriere': { t: 0, cam: [-2.7, 1.35, -5.2], cible: [0, .55, -.2], champ: 40 },
  'depart': { t: 0.9, hud: 1 },
  'vitesse': { t: 4.6, hud: 1 },
  'drift': { drift: 1.0, hud: 1 },
  'drift-cote': { drift: 0.9, cam: [5.2, 1.0, 3.6], cible: [0, .6, -.6], champ: 50 },
  'nitro': { t: 1.2, nitro: 1, hud: 1 },
};
const demandees = process.argv.slice(2);
const vues = Object.entries(VUES).filter(([n]) => !demandees.length || demandees.includes(n));

mkdirSync('captures', { recursive: true });
const serveur = await createServer({ server: { port: 0 }, logLevel: 'error' });
await serveur.listen();
const navigateur = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=1600,900'],
  defaultViewport: { width: 1600, height: 900 },
});
let echec = false;
try {
  const page = await navigateur.newPage();
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) { echec ||= m.type() === 'error'; console.log(`[${m.type()}]`, m.text().slice(0, 1500)); } });
  page.on('pageerror', (e) => { echec = true; console.log('[exception]', e.message); });
  await page.goto(`${serveur.resolvedUrls.local[0]}?manuel&auto`);
  await page.waitForFunction('window.jeu', { timeout: 20000 });
  console.log('GPU :', await page.evaluate(() => {
    const g = window.jeu.rendu.gl.getContext(), e = g.getExtension('WEBGL_debug_renderer_info');
    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?';
  }));
  for (const [nom, vue] of vues) {
    await page.evaluate((v) => {
      const j = window.jeu;
      document.getElementById('tableau').style.display = v.hud ? '' : 'none';
      j.cameraAuto = true;
      j.replacer(j.piste.longueur - 8);
      j.vehicule.nitro = v.nitro ? 1 : 0;
      j.avancer(v.t ?? 0.02);
      if (v.drift) for (let i = 0; i < 3600 && j.vehicule.tempsDrift < v.drift; i++) j.avancer(1 / 60);
      if (v.cam) {
        j.cameraAuto = false;
        const g = j.voiture.groupe, c = j.vue.camera;
        c.position.copy(g.localToWorld(g.position.clone().set(...v.cam)));
        c.up.set(0, 1, 0);
        c.lookAt(g.localToWorld(g.position.clone().set(...v.cible)));
        c.fov = v.champ;
        c.updateProjectionMatrix();
      }
      j.dessiner(1 / 60);
    }, vue);
    // toDataURL juste après le dessin : le tampon WebGL n'est pas conservé.
    if (vue.hud) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.jeu.dessiner(0); requestAnimationFrame(r); })));
    await page.screenshot({ path: `captures/${nom}.png` });
    console.log('ok', nom);
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exit(echec ? 1 : 0);
