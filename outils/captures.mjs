// Captures reproductibles et coût de chaque image :
//   node outils/captures.mjs [--qualite=moyenne] [--circuit=montmartre] [--mesure] [--telephone] [vue ...]     (m350 : en course à 350 m du départ)
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

/** d : départ sur le circuit ; v : vitesse ; t : secondes simulées ; cmd : commandes ; cam/cible : repère voiture. */
const VUES = {
  'arret': { d: -14, t: 1.2, cam: [3.5, 1.25, -5.9], cible: [-.75, .85, 1.2], champ: 50 },
  'vitesse': { d: -100, v: 66, t: 1.0, auto: 1, hud: 1 },
  'drift': { d: -72, e: -4.5, v: 46, t: 1.0, cap: .24, cmd: { gaz: 1, drift: true, direction: 0 }, amorce: -1, hud: 1 },
  'nitro': { d: -88, v: 60, t: .42, auto: 1, force: { nitro: true }, nitro: 1, hud: 1 },
  'poupe': { d: -14, t: 1.2, cam: [-1.7, 1.15, -4.9], cible: [0, .55, -.5], champ: 40 },
  'avant': { d: -14, t: .1, cam: [3.1, 1.15, 5.0], cible: [0, .5, .3], champ: 42 },
  'dessus': { d: 20, t: .1, cam: [-2.6, 2.7, -4.6], cible: [0, .7, .2], champ: 45 },
  'vitrines': { d: -40, t: .1, cam: [-3, 1.7, -4], cible: [16, 3.2, 9], champ: 62 },
  'seine': { d: 10, t: .1, cam: [1, 2.6, -8], cible: [-22, 2.6, 26], champ: 62 },
  // Course automatique avancée jusqu'à l'instant voulu : tour, secondes dans le tour
  'naissance': { tour: 2, s: .4, hud: 1 },
  'naissance4': { tour: 5, s: .4, hud: 1, prudent: 1 },
  'tour5': { tour: 5, s: 26, hud: 1, prudent: 1 },
  // Aperçu du lien : la tour entière à droite, la place du titre à gauche (circuit tour-eiffel)
  'affiche': { tour: 5, s: 37.7, prudent: 1, net: 1, cam: [-1.5, 1.35, -4.5], cible: [2.6, 3.5, 12], champ: 44 },
  'frolement': { evenement: 'frolement', s: .22, hud: 1 },
  'serie2': { evenement: 'frolement', serie: 2, s: .2, hud: 1 },
  'serie4': { evenement: 'frolement', serie: 4, s: .2, hud: 1 },
  'glissement': { evenement: 'glissement', s: .08, hud: 1 },
  'pointe': { d: 395, v: 92, t: .5, force: { nitro: true }, nitro: 1, hud: 1 },
  'choc': { evenement: 'choc', s: .1, hud: 1 },
  'fin': { etape: 'resultats', s: 3, hud: 1 },
  // Scènes : étape, secondes écoulées dans l'étape
  'titre': { etape: 'titre', s: 3, hud: 1 },
  'intro1': { etape: 'intro', s: 2.1, hud: 1 },
  'intro2': { etape: 'intro', s: 4.4, hud: 1 },
  'intro3': { etape: 'intro', s: 6.6, hud: 1 },
  'decompte': { etape: 'decompte', s: 1.3, hud: 1 },
  'arrivee': { etape: 'arrivee', s: 1.7, hud: 1 },
  'replay1': { etape: 'replay', s: 1.5, hud: 1 },
  'replay2': { etape: 'replay', s: 6, hud: 1 },
  'replay3': { etape: 'replay', s: 9.5, hud: 1 },
  'replay4': { etape: 'replay', s: 13, hud: 1 },
  'replay5': { etape: 'replay', s: 17, hud: 1 },
  'replay6': { etape: 'replay', s: 21, hud: 1 },
  'virage': { d: 210, v: 40, t: 1, auto: 1, hud: 1 },
};
const args = process.argv.slice(2), option = (n) => args.find((a) => a.startsWith(`--${n}`));
const demandees = args.filter((a) => !a.startsWith('--'));
for (const n of demandees) if (/^m\d+$/.test(n)) VUES[n] = { d: Number(n.slice(1)), v: args.includes('--circuit=peripherique') ? 72 : 34, t: .9, auto: 1, hud: 1 };
// t12 : au tour 5, 12 s après la ligne, derrière les 4 échos
for (const n of demandees) if (/^t\d+$/.test(n)) VUES[n] = { tour: 5, s: Number(n.slice(1)), hud: 1, prudent: 1 };
const circuit = option('circuit')?.split('=')[1];
const vues = Object.entries(VUES).filter(([n]) => !demandees.length || demandees.includes(n));
const qualite = option('qualite')?.split('=')[1] ?? 'moyenne';

mkdirSync('captures', { recursive: true });
const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const navigateur = await puppeteer.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  defaultViewport: option('telephone') ? { width: 844, height: 390, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true, isLandscape: true } : { width: 1920, height: 1080 },
});
let echec = false;
try {
  const page = await navigateur.newPage();
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) { echec ||= m.type() === 'error'; console.log(`[${m.type()}]`, m.text().slice(0, 1200)); } });
  page.on('pageerror', (e) => { echec = true; console.log('[exception]', e.message); });
  const t0 = Date.now();
  await page.goto(`${serveur.resolvedUrls.local[0]}?manuel&auto&qualite=${qualite}${circuit ? `&circuit=${circuit}` : ''}`);
  await page.waitForFunction('window.jeu?.voiture', { timeout: 40000 });
  console.log(`chargement ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const [nom, vue] of vues) {
    await page.evaluate((v) => {
      const j = window.jeu, a = j.vehicule;
      document.getElementById('tableau').style.display = v.hud ? '' : 'none';
      document.getElementById('aide').style.display = 'none';
      j.cameraAuto = true;
      const cadrer = () => {
        if (!v.cam) return;
        // Affiche : sans flou de vitesse
        if (v.net) j.flou = 0;
        const g = j.voiture.groupe, c = j.vue.camera;
        j.cameraAuto = false;
        c.position.copy(g.localToWorld(g.position.clone().set(...v.cam)));
        c.up.set(0, 1, 0);
        c.lookAt(g.localToWorld(g.position.clone().set(...v.cible)));
        c.fov = v.champ;
        c.updateProjectionMatrix();
        c.updateMatrixWorld();
        j.avancer(.034);
      };
      j.voiture.phares = j.voiture.neons = 1;
      if (v.etape) {
        if (['arrivee', 'replay', 'resultats'].includes(v.etape)) {
          if (!j.course.dernierTour) {
            j.automatique = true;
            j.recommencer();
            for (let i = 0; i < 60 * 260 && j.etape !== 'arrivee'; i++) j.mettreAJour(1 / 60);
          }
          j.passerA(v.etape);
        } else { j.recommencer(); j.passerA(v.etape); }
        j.avancer(v.s);
        return new Promise((r) => requestAnimationFrame(() => { j.dessiner(0); requestAnimationFrame(r); }));
      }
      if (j.etape !== 'course') j.recommencer();
      if (v.tour || v.evenement) {
        const c = j.course;
        j.automatique = true;
        j.demo.prudent = !!v.prudent;
        j.recommencer();
        let vu = false;
        const push = c.evenements.push;
        c.evenements.push = (...e) => { vu ||= e.some((x) => x.type === v.evenement); return push.apply(c.evenements, e); };
        for (let i = 0; i < 60 * 260; i++) {
          j.mettreAJour(1 / 60);
          if (v.evenement ? vu : v.tour === 6 ? c.phase === 'fin' : c.tour === v.tour) break;
        }
        c.evenements.push = push;
        if (v.serie) c.evenements.push({ type: 'frolement', echo: c.echos.reduce((a, b) => a.jeu < b.jeu ? a : b), serie: v.serie });
        j.avancer(v.s);
        cadrer();
        return new Promise((r) => requestAnimationFrame(() => { j.dessiner(0); requestAnimationFrame(r); }));
      }
      j.automatique = !!v.auto;
      j.replacer((j.piste.longueur + v.d) % j.piste.longueur, v.e ?? 0);
      a.vitesse = v.v ?? 0;
      a.nitro = v.nitro ?? .55;
      const neutre = { direction: 0, gaz: 0, frein: 0, drift: false, nitro: false };
      let i = 0;
      j.commandes = () => { i++; return { ...neutre, ...v.cmd, ...(v.amorce && i < 30 ? { direction: v.amorce } : {}) }; };
      // Laisse la caméra atteindre son régime avant l'action
      if (v.v) { const c = j.commandes; j.automatique = true; const d = a.repere.distance; j.replacer(d - v.v * .8, v.e ?? 0); a.vitesse = v.v; j.avancer(.8); j.commandes = c; j.automatique = !!v.auto; i = 0; a.trajectoire += v.cap ?? 0; }
      const nitro = v.force?.nitro;
      if (nitro) { j.automatique = false; j.commandes = () => ({ ...neutre, gaz: 1, nitro: true }); }
      j.avancer(v.t);
      cadrer();
      return new Promise((r) => requestAnimationFrame(() => { j.dessiner(0); requestAnimationFrame(r); }));
    }, vue);
    await new Promise((r) => setTimeout(r, vue.etape ? 900 : 250)); // fondus de l'interface
    await page.screenshot({ path: `captures/${circuit ? `${circuit}-` : ''}${nom}.png` });
    let mesure = '';
    if (option('mesure')) {
      const m = await page.evaluate(() => {
        const j = window.jeu, R = j.rendu, g = R.gl.getContext(), px = new Uint8Array(4);
        R.adaptatif = false;
        const image = () => { j.mettreAJour(0); j.dessiner(0); };
        for (let i = 0; i < 20; i++) image();
        g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
        const N = 60, serie = () => { const a = performance.now(); for (let i = 0; i < N; i++) image(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return (performance.now() - a) / N; };
        let ms = 0, sans = 0;
        // Avec et sans échos, en alternance : l'écart ne dépend pas des variations de la machine
        const n = j.course.echos.length;
        for (let k = 0; k < 3; k++) {
          ms += serie() / 3;
          if (n) { const garde = j.course.echos.splice(0); sans += serie() / 3; j.course.echos.push(...garde); }
        }
        image();
        return { ms, sans, n, appels: R.gl.info.render.calls, tri: R.gl.info.render.triangles };
      });
      mesure = `${m.ms.toFixed(1)} ms = ${(1000 / m.ms).toFixed(0)} images/s à 100 % (${m.appels} appels, ${(m.tri / 1000).toFixed(0)} k triangles)${m.n ? ` ; sans les ${m.n} échos ${m.sans.toFixed(1)} ms` : ''}`;
    }
    console.log(nom.padEnd(9), mesure || 'ok');
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
process.exit(echec ? 1 : 0);
