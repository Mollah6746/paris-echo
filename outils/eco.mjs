// Coût d'une image en qualité Éco comparé à la qualité moyenne : tour 5, 4 échos, 1080p, mêmes endroits, définition pleine de chaque qualité.
//   node outils/eco.mjs [circuit ...]
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const circuits = process.argv.slice(2);
if (!circuits.length) circuits.push('quais', 'montmartre', 'peripherique', 'tour-eiffel');
const ENDROITS = [3, 9, 15, 21, 26], serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1920, height: 1080 },
});
let echec = false;
try {
  for (const c of circuits) {
    const page = await nav.newPage();
    await page.goto(`${serveur.resolvedUrls.local[0]}?manuel&auto=peloton&qualite=moyenne&circuit=${c}&tour=5`);
    await page.waitForFunction('window.jeu?.voiture', { timeout: 60000 });
    const r = await page.evaluate((endroits) => {
      const j = window.jeu, R = j.rendu, g = R.gl.getContext(), px = new Uint8Array(4), somme = { moyenne: 0, eco: 0 };
      R.adaptatif = false;
      const images = (n) => { for (let i = 0; i < n; i++) { j.mettreAJour(0); j.dessiner(0); } g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); };
      let avant = 0;
      for (const s of endroits) {
        j.avancer(s - avant); avant = s;
        const m = { moyenne: 1e9, eco: 1e9 };
        for (let k = 0; k < 3; k++) for (const q in m) { j.changerQualite(q); images(10); const a = performance.now(); images(30); m[q] = Math.min(m[q], (performance.now() - a) / 30); }
        for (const q in m) somme[q] += m[q] / endroits.length;
      }
      return { ...somme, piste: j.piste.definition.cle, echos: j.course.echos.length };
    }, ENDROITS);
    const part = (r.eco / r.moyenne) * 100;
    echec ||= part > 40;
    console.log(`${c.padEnd(13)} ${r.echos} échos : moyenne ${r.moyenne.toFixed(1)} ms, éco ${r.eco.toFixed(1)} ms = ${part.toFixed(0)} %`);
    await page.close();
  }
} finally { await nav.close(); await serveur.close(); }
process.exit(echec ? 1 : 0);
