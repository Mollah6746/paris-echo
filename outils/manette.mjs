// Essai à la manette simulée, dans la vraie boucle du jeu.
//   node outils/manette.mjs [pc|telephone] [dossier de captures]     (sans argument : les deux)
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const partie = process.argv[2], dossier = process.argv[3] ?? 'captures/manette';
mkdirSync(dossier, { recursive: true });
const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let echecs = 0;
const verifier = (nom, ok, detail) => { if (!ok) echecs++; console.log(ok ? 'ok   ' : 'ÉCHEC', nom, '|', JSON.stringify(detail)); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const XBOX = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', SONY = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const [A, BR, X, Y, , R1, L2, R2, , START] = Array.from({ length: 10 }, (_, i) => i), HAUT = 12, BAS = 13, GAUCHE = 14, DROITE = 15;

async function ouvrir(vue) {
  const p = await nav.newPage(), erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => ['error', 'warn'].includes(m.type()) && erreurs.push(m.text().slice(0, 300)));
  await p.setViewport(vue);
  await p.evaluateOnNewDocument(() => {
    window.manettes = [null, null, null, null];
    window.secousses = [];
    window.brancher = (id) => { window.manettes[0] = { id, index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: { playEffect: async (t, o) => { window.secousses.push({ ...o, t: performance.now() }); }, reset: async () => {} } }; };
    navigator.getGamepads = () => window.manettes;
  });
  await p.goto(`${serveur.resolvedUrls.local[0]}?ips&qualite=basse`);
  await p.waitForFunction(() => document.getElementById('ips')?.textContent, { timeout: 60000 });
  const o = {
    p, erreurs,
    brancher: (id) => p.evaluate((i) => window.brancher(i), id).then(() => attendre(200)),
    debrancher: () => p.evaluate(() => { window.manettes[0] = null; }).then(() => attendre(250)),
    bouton: (i, v) => p.evaluate((n, x) => { const b = window.manettes[0].buttons[n]; b.value = x; b.pressed = x > .1; }, i, v),
    axe: (i, v) => p.evaluate((n, x) => { window.manettes[0].axes[n] = x; }, i, v),
    taper: async (i, apres = 250) => { await o.bouton(i, 1); await attendre(120); await o.bouton(i, 0); await attendre(apres); },
    etape: () => p.evaluate(() => document.body.dataset.etape),
    jusque: (x, ms = 15000) => p.waitForFunction((y) => document.body.dataset.etape === y, { timeout: ms }, x).then(() => true, () => false),
    choisi: () => p.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return { id: e.id, texte: e.textContent.trim().slice(0, 30), dedans: !!e.closest('#jeu, dialog'), trait: s.outlineStyle === 'solid' ? parseFloat(s.outlineWidth) : 0 }; }),
    vu: (s) => p.evaluate((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'), s),
    commandes: () => p.evaluate(() => window.jeu.commandes()),
    photo: (n) => p.screenshot({ path: `${dossier}/${n}.png` }),
    /** Va jusqu'à un élément du menu avec la croix seule. */
    aller: async (id, touches) => { for (const t of touches) { if ((await o.choisi()).id === id) break; await o.taper(t, 90); } return (await o.choisi()).id === id; },
  };
  return o;
}

async function pc() {
  const o = await ouvrir({ width: 1280, height: 720 }), { p } = o;
  verifier('sans manette, rien ne change', !await o.vu('#reglages-manette') && !await p.evaluate(() => document.body.classList.contains('manette')), null);
  await o.brancher(XBOX);
  verifier('message « Manette connectée »', await p.$eval('#avis-manette', (e) => !e.hidden && e.textContent) === 'Manette connectée', null);
  verifier('branchée mais pas utilisée : le clavier garde la main', !await p.evaluate(() => document.body.classList.contains('manette')), null);
  await o.axe(0, .1); await attendre(150);
  verifier('un stick mal centré ne prend pas la main', !await p.evaluate(() => document.body.classList.contains('manette')), null);
  await o.axe(0, 0);
  await o.taper(BAS);
  let c = await o.choisi();
  verifier('écran-titre : un élément choisi, bien visible', c.dedans && c.trait >= 3, c);
  await o.photo('1-titre');
  await o.taper(R1, 2500);
  verifier('RB change de circuit', await p.evaluate(() => window.jeu.piste.definition.cle) === 'montmartre', await p.evaluate(() => window.jeu.piste.definition.cle));
  await o.taper(4, 2500);
  verifier('LB revient aux quais', await p.evaluate(() => document.querySelector('.circuit[aria-pressed=true] strong').textContent) === 'Quais de Seine', null);

  // Tous les boutons visibles du titre sont-ils atteignables à la croix ?
  const parcourir = (racine) => p.evaluate(async (q) => {
    const { voisinDe } = await import('/src/interface/manette.ts'), z = document.querySelector(q);
    const l = [...z.querySelectorAll('button, input:not([type=text]), summary')].filter((e) => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const vus = new Set([document.activeElement]), file = [document.activeElement];
    while (file.length) { const e = file.pop(); for (const s of ['gauche', 'droite', 'haut', 'bas']) { const v = voisinDe(e, l, s); if (v && !vus.has(v)) { vus.add(v); file.push(v); } } }
    return { total: l.length, manquants: l.filter((e) => !vus.has(e)).map((e) => e.id || e.textContent.slice(0, 20)) };
  }, racine);
  let r = await parcourir('#jeu');
  verifier('titre : tout est atteignable', r.total > 5 && !r.manquants.length, r);

  await p.evaluate(() => document.getElementById('ouvrir-garage').focus());
  await o.taper(A, 1200);
  c = await o.choisi();
  verifier('A ouvre le garage, avec un élément choisi', await o.etape() === 'garage' && c.dedans && c.trait >= 3, [await o.etape(), c]);
  r = await parcourir('#garage');
  verifier('garage : tout est atteignable', r.total > 5 && !r.manquants.length, r);
  const nom = () => p.$eval('#garage-nom', (e) => e.textContent), avant = await nom();
  await o.taper(R1, 700);
  verifier('RB change de voiture', await nom() !== avant, [avant, await nom()]);
  await o.taper(4, 500);
  await o.photo('2-garage');
  await o.taper(BR, 900);
  verifier('B revient au titre', await o.etape() === 'titre', await o.etape());
  await p.evaluate(() => document.getElementById('ouvrir-stats').focus());
  await o.taper(A, 500);
  verifier('A ouvre les statistiques', await p.$eval('#statistiques', (d) => d.open), null);
  await o.taper(BR, 500);
  verifier('B les ferme', !await p.$eval('#statistiques', (d) => d.open), null);

  await o.taper(START, 300);
  verifier('Start lance la course', await o.jusque('intro', 4000), await o.etape());
  console.log('info  son après un bouton de manette seul :', await p.evaluate(() => window.jeu.son.contexte?.state), '|', await p.$eval('#avis-manette', (e) => e.hidden ? '' : e.textContent));
  await attendre(700);
  await o.taper(A, 300);
  verifier('A passe l’introduction', await o.etape() !== 'intro', await o.etape());
  await o.jusque('course');
  verifier('aide à l’écran : boutons Xbox', await o.vu('#aide-manette') && !await o.vu('#aide') && /RT.*LT.*A.*X.*Y.*Menu/.test(await p.$eval('#aide-manette', (e) => e.textContent)), await p.$eval('#aide-manette', (e) => e.textContent));
  await o.bouton(R2, .5); await attendre(150);
  c = await o.commandes();
  verifier('gâchette droite à moitié : gaz dosés', c.gaz > .35 && c.gaz < .6 && c.frein === 0, c);
  await o.bouton(R2, 1); await attendre(150);
  c = await o.commandes();
  verifier('gâchette à fond : pleins gaz', c.gaz === 1, c);
  await o.bouton(R2, 0); await o.bouton(L2, .7); await attendre(100);
  c = await o.commandes();
  verifier('gâchette gauche : frein dosé', c.frein > .5 && c.frein < .8 && c.gaz === 0, c);
  await o.bouton(L2, 0);
  await o.axe(0, .5); await attendre(80); const demi = (await o.commandes()).direction;
  await o.axe(0, 1); await attendre(80); const fond = (await o.commandes()).direction;
  verifier('stick à droite : progressif, puis à fond', demi < 0 && demi > -.7 && fond === -1, [demi, fond]);
  await o.axe(0, 0); await o.bouton(GAUCHE, 1); await attendre(80);
  c = await o.commandes();
  verifier('croix à gauche : tourne à gauche', c.direction === 1, c);
  await o.bouton(GAUCHE, 0);
  for (const [i, k, n] of [[A, 'drift', 'A'], [X, 'nitro', 'X'], [R1, 'nitro', 'RB']]) { await o.bouton(i, 1); await attendre(80); c = await o.commandes(); await o.bouton(i, 0); await attendre(80); verifier(`${n} : ${k}`, c[k] && !(await o.commandes())[k], c); }

  // Conduite réelle : la voiture avance, dérive, et la manette vibre
  await o.bouton(R2, 1); await attendre(3500);
  const v = await p.evaluate(() => window.jeu.vehicule.vitesse * 3.6);
  verifier('la voiture avance', v > 60, v);
  await o.photo('3-course');
  await p.evaluate(() => { window.secousses.length = 0; window.jeu.vehicule.nitro = 1; });
  await o.bouton(X, 1); await attendre(700); await o.bouton(X, 0);
  verifier('la nitro fait vibrer', await p.evaluate(() => window.secousses.length) > 2, await p.evaluate(() => window.secousses.slice(0, 3)));
  await p.evaluate(() => { window.jeu.replacer(); }); await attendre(1500);
  await p.evaluate(() => { window.jeu.vehicule.vitesse = 40; window.secousses.length = 0; });
  await o.bouton(A, 1); await o.axe(0, .8); await attendre(500);
  const drift = await p.evaluate(() => [window.jeu.vehicule.drift, window.secousses.length]);
  await o.bouton(A, 0); await o.axe(0, 0);
  verifier('le drift fait vibrer', drift[0] !== 0 && drift[1] > 1, drift);
  const secousse = (type) => p.evaluate((t) => {
    window.secousses.length = 0;
    window.jeu.onSecousse(...(t === 'choc' ? [320, 1, .8] : [160, .3, .62]));
    return window.secousses.map((s) => [s.duration, s.strongMagnitude, s.weakMagnitude]);
  }, type);
  const [choc, frol] = [await secousse('choc'), await secousse('frolement')];
  verifier('choc plus fort que le frôlement', choc[0]?.[1] > frol[0]?.[1], [choc, frol]);
  await p.evaluate(() => document.getElementById('calme').click());
  verifier('option « réduire les tremblements » : plus de vibrations', !(await secousse('choc')).length, null);
  await p.evaluate(() => document.getElementById('calme').click());
  await p.evaluate(() => { const j = window.jeu, r = j.replacer.bind(j); window.replaces = 0; j.replacer = () => { window.replaces++; r(); }; });
  await o.taper(Y);
  verifier('Y replace la voiture', await p.evaluate(() => window.replaces) === 1, null);

  await o.taper(START, 300);
  c = await o.choisi();
  verifier('Start met en pause, « Reprendre » choisi', await o.vu('#pause') && c.id === 'reprendre' && c.trait >= 3, c);
  verifier('réglages de la manette visibles', await o.vu('#reglages-manette'), null);
  r = await parcourir('#pause');
  verifier('pause : tout est atteignable', r.total > 10 && !r.manquants.length, r);
  await p.evaluate(() => document.querySelector('[data-stick=vive]').focus());
  await o.taper(A);
  await o.photo('4-pause');
  verifier('sensibilité réglée et mémorisée', JSON.parse(await p.evaluate(() => localStorage.getItem('paris-echo:manette'))).sensibilite === 'vive', await p.evaluate(() => localStorage.getItem('paris-echo:manette')));
  await p.evaluate(() => { document.getElementById('volume-musique').focus(); });
  const vol = await p.$eval('#volume-musique', (e) => +e.value);
  await o.taper(GAUCHE);
  verifier('la croix règle le volume', await p.$eval('#volume-musique', (e) => +e.value) === vol - 5, vol);
  await o.taper(DROITE);
  await p.evaluate(() => document.getElementById('reprendre').focus());
  await o.bouton(A, 1); await attendre(200);
  c = await o.commandes();
  verifier('A reprend, sans déclencher de drift', !await o.vu('#pause') && !c.drift, c);
  await o.bouton(A, 0); await o.taper(START); await o.taper(BR);
  verifier('B reprend aussi', !await o.vu('#pause'), null);

  await p.keyboard.press('ArrowUp'); await attendre(100);
  verifier('une touche rend la main au clavier', !await p.evaluate(() => document.body.classList.contains('manette')) && await o.vu('#aide'), null);
  await o.bouton(R2, 0); await attendre(80); await o.bouton(R2, 1); await attendre(150);
  await o.debrancher();
  verifier('débranchée en course : pause et message', await o.vu('#pause') && await p.$eval('#avis-manette', (e) => e.textContent) === 'Manette débranchée', null);
  await o.photo('5-debranchee');
  await o.brancher(SONY); await o.taper(BAS);
  verifier('rebranchée (PlayStation) : boutons renommés', await p.$eval('#aide-manette', (e) => /R2.*L2.*Croix.*Carré.*Triangle.*Options/.test(e.textContent)), await p.$eval('#aide-manette', (e) => e.textContent));
  await p.evaluate(() => document.getElementById('reprendre').focus());
  await o.taper(A);
  await o.photo('6-playstation');

  // Arrivée, replay, résultats
  await p.evaluate(() => { const j = window.jeu; j.automatique = true; for (let i = 0; i < 60 * 260 && j.etape === 'course'; i++) j.mettreAJour(1 / 60); j.automatique = false; });
  await o.taper(A, 150);
  verifier('un drift à l’arrivée ne coupe pas le ralenti', await o.etape() === 'arrivee', await o.etape());
  await o.jusque('replay'); await attendre(600); await o.taper(A, 500);
  verifier('A passe le replay', await o.jusque('resultats', 5000), await o.etape());
  await attendre(600);
  if ((await o.choisi()).id !== 'rejouer') await o.taper(DROITE);
  c = await o.choisi();
  verifier('résultats : élément choisi visible', c.dedans && c.trait >= 3, c);
  r = await parcourir('#fin');
  verifier('résultats : tout est atteignable', r.total > 2 && !r.manquants.length, r);
  await o.photo('7-resultats');
  await p.evaluate(() => document.getElementById('photo-fin').focus());
  await o.taper(A, 700);
  verifier('A ouvre la photo', await o.vu('#photo-panneau'), null);
  r = await parcourir('#photo-panneau');
  verifier('photo : tout est atteignable', r.total > 5 && !r.manquants.length, r);
  await o.taper(BR, 500);
  verifier('B ferme la photo', !await o.vu('#photo-panneau') && await o.etape() === 'resultats', await o.etape());
  await o.taper(BR, 900);
  verifier('B revient aux circuits', await o.etape() === 'titre', await o.etape());
  verifier('aucune erreur (PC)', !o.erreurs.length, o.erreurs);
  await p.close();
}

async function telephone() {
  const o = await ouvrir({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }), { p } = o;
  await p.touchscreen.tap(8, 200); await attendre(200);
  await p.tap('#courir'); await o.jusque('intro', 4000); await attendre(700); await p.touchscreen.tap(420, 200);
  await o.jusque('course');
  verifier('au doigt : joystick et boutons visibles', await o.vu('#joystick') && await o.vu('[data-action=drift]'), null);
  await o.brancher(XBOX);
  verifier('manette branchée mais pas utilisée : le tactile reste', await o.vu('#joystick'), null);
  await o.bouton(R2, 1); await attendre(400);
  verifier('manette utilisée : le tactile disparaît', !await o.vu('#joystick') && !await o.vu('#tactile button'), null);
  await o.photo('8-telephone-course');
  await o.taper(START, 300);
  const c = await o.choisi(), r = await p.evaluate(() => { const e = document.getElementById('reglages-manette').getBoundingClientRect(); return { gauche: e.left, droite: e.right, largeur: innerWidth }; });
  verifier('pause au téléphone : choix visible, réglages dans l’écran', c.id === 'reprendre' && c.trait >= 3 && r.gauche >= 0 && r.droite <= r.largeur, [c, r]);
  await o.photo('9-telephone-pause');
  await p.evaluate(() => document.getElementById('reglages-manette').scrollIntoView({ block: 'center' })); await o.photo('10-telephone-reglages');
  await o.taper(BR);
  await p.touchscreen.tap(420, 150); await attendre(200);
  verifier('toucher l’écran rend le tactile', await o.vu('#joystick') && !await p.evaluate(() => document.body.classList.contains('manette')), null);
  await o.bouton(R2, 0); await attendre(80); await o.bouton(R2, 1); await attendre(150); await o.debrancher();
  verifier('débranchée : pause, et le tactile revient', await o.vu('#pause') && !await p.evaluate(() => document.body.classList.contains('manette')), null);
  verifier('aucune erreur (téléphone)', !o.erreurs.length, o.erreurs);
  await p.close();
}

try {
  if (!partie || partie === 'pc') await pc();
  if (!partie || partie === 'telephone') await telephone();
} finally { await nav.close(); await serveur.close(); }
console.log(echecs ? `${echecs} échec(s)` : 'Tout est bon.');
process.exit(echecs ? 1 : 0);
