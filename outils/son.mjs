// Musique : chaque couche est-elle audible, sans saturation ni claquement au bouclage ?
//   node outils/son.mjs
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] });
let echec = false;
try {
  const p = await nav.newPage();
  await p.goto(`${serveur.resolvedUrls.local[0]}?manuel&auto&qualite=basse`);
  const r = await p.evaluate(async () => {
    const { COUCHES, GAINS, preparerCouche } = await import('/src/son/musique.ts'), lignes = [];
    let mix = null;
    for (let i = 0; i < COUCHES.length; i++) {
      const t = performance.now(), b = await preparerCouche(i), d = b.getChannelData(0), n = d.length;
      mix ??= new Float32Array(n);
      let s = 0, c = 0, pas = 0, cm = 0, sm = 0;
      for (let k = 0; k < n; k++) { s += d[k] ** 2; c = Math.max(c, Math.abs(d[k])); if (k) pas = Math.max(pas, Math.abs(d[k] - d[k - 1])); mix[k] += d[k]; cm = Math.max(cm, Math.abs(mix[k])); sm += mix[k] ** 2; }
      lignes.push({ gain: GAINS[i], couche: COUCHES[i], calcul: Math.round(performance.now() - t), moyenne: Math.sqrt(s / n), crete: c, bouclage: Math.abs(d[0] - d[n - 1]), pas, melange: Math.sqrt(sm / n), creteMelange: cm, duree: b.duration });
    }
    return lignes;
  });
  for (const l of r) {
    const ok = l.moyenne > .01 && l.bouclage <= l.pas && l.creteMelange < 1.6;
    echec ||= !ok;
    console.log(ok ? 'ok   ' : 'ÉCHEC', l.couche.padEnd(9), `gain ${l.gain}, moyenne ${l.moyenne.toFixed(3)}, crête ${l.crete.toFixed(2)}, saut au bouclage ${l.bouclage.toFixed(3)} (max normal ${l.pas.toFixed(3)}) ; mélange jusqu'ici ${l.melange.toFixed(3)}, crête ${l.creteMelange.toFixed(2)} ; ${l.duree.toFixed(2)} s, calculée en ${l.calcul} ms`);
  }
} finally { await nav.close(); await serveur.close(); }
process.exit(echec ? 1 : 0);
