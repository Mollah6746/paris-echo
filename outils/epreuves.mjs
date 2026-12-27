// Essais dans la vraie boucle du jeu : défi du jour, lien de partage, statistiques, option de confort, puis conduite au doigt.
//   node outils/epreuves.mjs [defi|doigts]     (sans argument : tout)
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const partie = process.argv[2], serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const adresse = serveur.resolvedUrls.local[0];
const nav = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } });
let echecs = 0;
const verifier = (nom, ok, detail) => { if (!ok) echecs++; console.log(ok ? 'ok   ' : 'ÉCHEC', nom, '|', JSON.stringify(detail)); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms)), erreurs = [];
const ouvrir = async (suite, vue) => {
  const c = await nav.createBrowserContext(), p = await c.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => ['error', 'warn'].includes(m.type()) && erreurs.push(m.text().slice(0, 300)));
  if (vue) await p.setViewport(vue);
  await p.goto(`${adresse}?ips&qualite=eco${suite}`);
  await p.waitForFunction(() => document.getElementById('ips')?.textContent, { timeout: 40000 });
  return p;
};
/** Le pilote de démonstration termine la course, sans attendre. */
const finir = (p) => p.evaluate(() => { const j = window.jeu; j.passerA('course'); j.automatique = true; for (let i = 0; i < 60 * 260 && j.etape !== 'arrivee'; i++) j.mettreAJour(1 / 60); j.automatique = false; j.passerA('resultats'); return j.course.total; });
const texte = (p, id) => p.evaluate((i) => document.getElementById(i).textContent, id), etape = (p) => p.evaluate(() => document.body.dataset.etape);
try {
  if (!partie || partie === 'defi') {
    const p = await ouvrir('&voiture=pave');
    const avant = await p.evaluate(() => window.jeu.voiture.modele.cle);
    await p.click('#jour'); await p.waitForFunction(() => document.body.dataset.etape === 'intro', { timeout: 30000 });
    const e = await p.evaluate(() => { const j = window.jeu; return { circuit: j.piste.definition === j.epreuve.defi.circuit, voiture: j.voiture.modele.cle === j.epreuve.defi.voiture, profil: j.choix.voiture }; });
    verifier('le défi impose son circuit et sa voiture', e.circuit && e.voiture, e);
    await p.keyboard.press('Enter'); await attendre(3200);
    verifier('l’objectif s’affiche en course', /^Défi : /.test(await texte(p, 'objectif')), await texte(p, 'objectif'));
    await finir(p); await attendre(200);
    const f = await p.evaluate(() => ({ bilan: document.getElementById('fin-epreuve').innerText, garde: JSON.parse(localStorage.getItem('paris-echo:defi')), courses: JSON.parse(localStorage.getItem('paris-echo:courses')) }));
    verifier('le résultat du défi est affiché et gardé', /^Défi du jour/.test(f.bilan) && Object.keys(f.garde).length === 1, f.bilan);
    verifier('la course rejoint les statistiques, une seule fois', f.courses.length === 1 && f.courses[0].tours.length === 5 && !!f.courses[0].defi, f.courses.length);
    // Partage : on peut écrire un nom, même avec les lettres des raccourcis
    await p.click('#partager'); await p.click('#partage-nom'); await p.keyboard.type('Mapg');
    const s = await p.evaluate(() => ({ lien: document.getElementById('partage-lien').value, muet: window.jeu.son.reglages.coupe, photo: window.photo.actif, etape: document.body.dataset.etape }));
    verifier('le nom s’écrit sans déclencher les raccourcis', s.lien.endsWith('.Mapg') && !s.muet && !s.photo && s.etape === 'resultats', s);
    await p.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.copie = t; }; }); await p.click('#partage-copier'); await attendre(100);
    verifier('le lien est copié', await p.evaluate(() => window.copie) === s.lien && await texte(p, 'partage-etat') === 'Lien copié', await texte(p, 'partage-etat'));
    await p.keyboard.press('Escape'); await attendre(100);
    verifier('Échap ferme la fenêtre sans quitter les résultats', await etape(p) === 'resultats' && !await p.$('dialog[open]'), await etape(p));
    const total = await p.evaluate(() => window.jeu.course.total);
    await p.click('#menu'); await attendre(300);
    verifier('la voiture du joueur revient à l’accueil', await p.evaluate(() => window.jeu.voiture.modele.cle) === avant && await p.evaluate(() => window.jeu.epreuve) === null, avant);
    // Statistiques et export
    await p.evaluate(() => { const f = URL.createObjectURL; URL.createObjectURL = (b) => { window.fichier = b; return f.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { window.nomFichier = this.download; }; });
    await p.click('#ouvrir-stats'); await p.keyboard.press('ArrowRight'); await attendre(150); await p.click('#stats-export');
    const x = await p.evaluate(async () => ({ lignes: (await window.fichier.text()).trim().split('\r\n').length, nom: window.nomFichier, courses: document.querySelectorAll('#stats-courses details').length }));
    verifier('l’export contient une ligne par tour', x.lignes === 6 && /^paris-echo-statistiques-.*\.csv$/.test(x.nom) && x.courses === 1, x);
    // Le lien reçu par quelqu'un d'autre
    const ancre = s.lien.slice(s.lien.indexOf('#')), q = await ouvrir(ancre);
    const i = { titre: await texte(q, 'invitation-titre'), jour: await q.evaluate(() => document.getElementById('jour').hidden) };
    verifier('le lien affiche le temps à battre', i.titre.startsWith('Mapg vous défie : 2:') || i.titre.startsWith('Mapg vous défie : 3:'), i);
    await q.click('#relever'); await q.waitForFunction(() => document.body.dataset.etape === 'intro', { timeout: 30000 });
    const t = await finir(q); await attendre(100);
    verifier('l’arrivée compare les deux temps', /sur Mapg$/.test(await q.evaluate(() => document.getElementById('fin-epreuve').innerText.trim())), { bilan: await q.evaluate(() => document.getElementById('fin-epreuve').innerText), moi: +t.toFixed(3), lui: +total.toFixed(3) });
    await q.evaluate(() => { location.hash = '#temps=abime'; }); await attendre(100);
    verifier('un lien abîmé est signalé', await texte(q, 'invitation-titre') === 'Ce lien est incomplet', await texte(q, 'invitation-titre'));
    // Confort
    await q.evaluate(() => document.getElementById('calme').click());
    const calme = await q.evaluate(() => { const j = window.jeu, R = j.rendu; R.onde = 1; R.declencherOnde(); return { onde: R.onde, classe: document.body.classList.contains('calme'), garde: localStorage.getItem('paris-echo:calme') }; });
    verifier('l’option de confort coupe l’onde de choc et reste gardée', calme.onde === 1 && calme.classe && calme.garde === 'oui', calme);
  }
  if (!partie || partie === 'doigts') {
    const p = await ouvrir('', { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true });
    const cdp = await p.createCDPSession(), doigts = new Map();
    const toucher = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...doigts].map(([id, [x, y]]) => ({ id, x, y })) });
    const poser = async (id, x, y) => { doigts.set(id, [x, y]); await toucher('touchStart'); }, glisser = async (id, x, y) => { doigts.set(id, [x, y]); await toucher('touchMove'); }, lever = async (id) => { doigts.delete(id); await toucher('touchEnd'); };
    const centre = (s) => p.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s);
    const v = () => p.evaluate(() => { const a = window.jeu.vehicule; return { vitesse: a.vitesse, direction: a.direction, drift: a.drift, nitro: a.nitroActive, phase: window.jeu.course.phase }; });
    verifier('un téléphone montre les commandes au doigt et calcule une image fine', await p.evaluate(() => document.body.classList.contains('tactile') && window.jeu.rendu.densite === 1), await p.evaluate(() => window.jeu.rendu.gl.domElement.width));
    await p.touchscreen.tap(300, 330); await attendre(300);
    verifier('toucher le décor de l’accueil ne lance rien', await etape(p) === 'titre', await etape(p));
    await p.tap('#courir'); await attendre(900);
    verifier('Courir lance la course et le son', await etape(p) === 'intro' && await p.evaluate(() => window.jeu.son.contexte?.state) === 'running', await etape(p));
    await p.touchscreen.tap(400, 200); await p.waitForFunction(() => document.body.dataset.etape === 'course', { timeout: 9000 });
    await attendre(1500); let a = await v();
    verifier('la voiture accélère seule', a.vitesse > 12, a);
    const stick = () => p.evaluate(() => { const j = document.getElementById('joystick'), r = j.getBoundingClientRect(), i = j.firstElementChild.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, bouton: i.x + i.width / 2 - r.x - r.width / 2, rayon: r.width / 2, tenu: j.classList.contains('tenu'), visible: r.width > 0 && r.left >= 0 && r.bottom <= innerHeight }; });
    const repos = await stick();
    verifier('le joystick est visible au repos, en bas à gauche, bouton au centre', repos.visible && !repos.tenu && repos.x < 200 && repos.y > 260 && Math.abs(repos.bouton) < 1, repos);
    await poser(1, 160, 270); let s = await stick();
    verifier('posé à côté, il se place sous le pouce, sans à-coup', Math.abs(s.x - 160) < 1 && Math.abs(s.y - 270) < 1 && s.tenu && Math.abs(s.bouton) < 1, s);
    await glisser(1, 190, 255); s = await stick(); await attendre(350); a = await v();
    verifier('un demi-geste à droite tourne un peu à droite, le bouton suit sans retard', a.direction < -.15 && a.direction > -.7 && Math.abs(s.bouton - 30) < 1, [a.direction, s.bouton]);
    await glisser(1, 60, 270); await attendre(300); a = await v(); s = await stick();
    verifier('pouce sorti du cercle à gauche : à fond, bouton au bord', a.direction > .95 && s.bouton < -40 && s.bouton > -s.rayon, [a.direction, s.bouton]);
    await glisser(1, 150, 270); await attendre(300); a = await v();
    verifier('revenir de l’autre côté répond aussitôt', a.direction < -.2, a.direction);
    await p.evaluate(() => { const s = window.suite = []; const f = () => { s.push(window.jeu.commandes().direction); if (s.length < 90) requestAnimationFrame(f); }; f(); });
    await lever(1); await attendre(500); const suite = await p.evaluate(() => window.suite), pendant = suite.filter((x) => x > suite[0] + .02 && x < -.005).length; a = await v(); s = await stick();
    verifier('doigt levé : redressement en douceur, bouton au centre', suite[0] < -.2 && pendant >= 2 && Math.abs(a.direction) < .05 && Math.abs(s.bouton) < 1 && Math.abs(s.x - repos.x) < 1 && !s.tenu, [pendant, a.direction, s]);
    await p.evaluate(() => { const j = window.jeu; j.replacer(20); j.vehicule.vitesse = 40; j.vehicule.nitro = 1; });
    const [dx, dy] = await centre('[data-action=drift]'), [nx, ny] = await centre('[data-action=nitro]'), [fx, fy] = await centre('[data-action=frein]');
    await poser(1, 140, 300); await glisser(1, 200, 300); await poser(2, dx, dy); await attendre(300); a = await v();
    verifier('deux pouces ensemble : direction et drift', a.drift === -1, a.drift);
    await poser(3, nx, ny); await attendre(50); const ordres = await p.evaluate(() => window.jeu.commandes());
    verifier('joystick, drift et nitro en même temps', ordres.drift && ordres.nitro && ordres.direction < -.9 && ordres.gaz === 1, ordres);
    await lever(3);
    await glisser(2, nx, ny); await attendre(200); a = await v();
    verifier('le pouce passe du drift à la nitro sans se lever', a.nitro && !a.drift, a);
    await lever(2); await lever(1);
    await p.evaluate(() => { const j = window.jeu; j.replacer(20); j.vehicule.vitesse = 40; });
    const jusque = (f) => p.waitForFunction(f, { timeout: 4000 }).catch(() => {});
    await poser(3, fx, fy); await jusque(() => window.jeu.vehicule.vitesse < 30); a = await v(); await lever(3);
    verifier('le frein ralentit', a.vitesse < 30, +a.vitesse.toFixed(1));
    await poser(4, dx, dy); await p.evaluate(() => document.getElementById('bouton-pause').click()); await attendre(200); doigts.clear(); await toucher('touchCancel');
    verifier('Pause ouvre le menu et relâche tout', await p.evaluate(() => !document.getElementById('pause').hidden && !document.querySelector('#tactile .tenu')), await etape(p));
    await p.tap('#replacer'); await attendre(200);
    verifier('Replacer remet en route', await p.evaluate(() => document.getElementById('pause').hidden), await etape(p));
    // Rotation du téléphone
    const paysage = { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, tourner = (d) => p.setViewport(d ? { ...paysage, width: 390, height: 844, isLandscape: false } : paysage);
    const releve = () => p.evaluate(() => ({ ouvert: document.getElementById('tourner').open, temps: window.jeu.course.temps, x: window.jeu.vehicule.z, etape: document.body.dataset.etape, message: document.getElementById('message-titre').textContent, pause: !document.getElementById('pause').hidden, toile: [document.querySelector('#jeu > canvas, canvas').clientWidth, innerWidth], son: window.jeu.son.contexte.state }));
    await attendre(400); await tourner(true); await attendre(300); let o = await releve(); await attendre(500); let o2 = await releve();
    verifier('debout : l’écran « Tournez », course et son en pause', o.ouvert && o.temps === o2.temps && o.x === o2.x && o2.son === 'suspended', o2);
    await p.evaluate(() => { window.position = window.jeu.vehicule.z; }); await tourner(false); await attendre(700); o = await releve();
    verifier('en paysage : court décompte, la course attend', !o.ouvert && /^[123]$/.test(o.message) && o.x === o2.x && o.etape === 'course' && o.toile[0] === o.toile[1], o);
    await p.waitForFunction(() => window.jeu.vehicule.z !== window.position, { timeout: 4000 }); await attendre(300); o = await releve();
    verifier('puis elle reprend où elle en était', o.message === 'Partez' && !o.pause && o.son === 'running' && o.etape === 'course', o);
    // Réglages de la pause, et mode Incliner avec un capteur simulé
    const penche = (roulis) => p.evaluate((g) => { clearInterval(window.capteur); window.capteur = setInterval(() => { const r = Math.PI / 180, e = (screen.orientation.angle || 0) * r, X = -Math.sin(g * r) * .8, Y = Math.cos(g * r) * .8, x = X * Math.cos(e) + Y * Math.sin(e), y = -X * Math.sin(e) + Y * Math.cos(e); dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: Math.asin(y) / r, gamma: Math.atan2(-x, .6) / r })); }, 16); }, roulis);
    const pause = (oui) => p.evaluate((x) => document.getElementById(x ? 'bouton-pause' : 'reprendre').click(), oui), etat = () => p.evaluate(() => ({ mode: document.querySelector('#pause [data-mode][aria-pressed=true]').dataset.mode, force: document.querySelector('#pause [data-sensibilite][aria-pressed=true]').dataset.sensibilite, recentrer: !document.querySelector('#pause [data-recentrer]').hidden, texte: document.querySelector('#pause .direction p').textContent, garde: localStorage.getItem('paris-echo:direction'), stick: document.getElementById('joystick').offsetWidth }));
    await pause(true); await p.tap('#pause [data-sensibilite=vive]'); await p.tap('#pause [data-mode=incliner]'); await attendre(1500); let r = await etat();
    verifier('sans capteur : on l’explique et on garde le joystick', r.mode === 'joystick' && /joystick/.test(r.texte) && r.force === 'vive' && !r.recentrer, r);
    await p.evaluate(() => { DeviceOrientationEvent.requestPermission = async () => 'denied'; }); await p.tap('#pause [data-mode=incliner]'); await attendre(200); r = await etat();
    verifier('iPhone, autorisation refusée : expliqué, retour au joystick', r.mode === 'joystick' && /refusé/.test(r.texte), r.texte);
    await p.evaluate(() => { DeviceOrientationEvent.requestPermission = async () => 'granted'; }); await penche(8); await p.tap('#pause [data-mode=incliner]'); await attendre(400); r = await etat();
    verifier('autorisation accordée : mode Incliner, mémorisé, avec Recentrer', r.mode === 'incliner' && r.recentrer && JSON.parse(r.garde).mode === 'incliner' && JSON.parse(r.garde).sensibilite === 'vive', r);
    await p.tap('#pause [data-sensibilite=normale]'); await p.tap('#pause [data-recentrer]'); await pause(false);
    const rouler = async (g) => { await penche(g); await p.evaluate(() => { const j = window.jeu; j.replacer(20); j.vehicule.vitesse = 20; }); await attendre(450); return (await v()).direction; };
    const droit = await rouler(9), aDroite = await rouler(30), aGauche = await rouler(-14);
    r = await p.evaluate(() => ({ stick: document.getElementById('joystick').offsetWidth, boutons: [...document.querySelectorAll('#tactile [data-action]')].every((b) => b.offsetWidth > 40) }));
    verifier('incliner tourne du bon côté, zone neutre au centre, joystick caché, boutons présents', droit === 0 && aDroite < -.4 && aGauche > .4 && r.stick === 0 && r.boutons, [droit, aDroite, aGauche, r]);
    await p.evaluate(() => { const j = window.jeu; j.replacer(20); j.vehicule.vitesse = 30; });
    await poser(5, dx, dy); await jusque(() => window.jeu.vehicule.drift === 1); a = await v(); await lever(5); verifier('le drift marche en inclinant', a.drift === 1, a);
    // Nouveau décompte, téléphone tenu de travers : c'est la nouvelle position neutre
    await penche(-14); await pause(true); await p.tap('#recommencer'); await p.waitForFunction(() => document.body.dataset.etape === 'course', { timeout: 6000 }); await attendre(400); a = await v();
    verifier('le décompte règle la position de départ', a.direction === 0, a.direction);
    // Un « retour » du navigateur pendant la course met en pause, sans quitter la page
    await p.evaluate(() => history.back()); await attendre(500);
    verifier('retour accidentel : pause, la page reste', await p.evaluate(() => !document.getElementById('pause').hidden && !!window.jeu), await etape(p));
    await p.tap('#pause [data-mode=joystick]'); await pause(false);
    verifier('retour au joystick', await p.evaluate(() => document.getElementById('joystick').offsetWidth > 100), 'joystick');
    await p.keyboard.press('ArrowUp'); 
    verifier('une touche de conduite rend la main au clavier', !await p.evaluate(() => document.body.classList.contains('tactile')), 'clavier');
  }
  verifier('aucune erreur dans la console', erreurs.length === 0, erreurs);
} finally { await nav.close(); await serveur.close(); }
process.exit(echecs ? 1 : 0);
