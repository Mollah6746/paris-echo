// Essai au clavier, dans la vraie boucle du jeu : titre, introduction, son, arrivée, replay, départ, nitro, replacement, marche arrière, pause, recommencer.
//   node outils/clavier.mjs [course|circuits|qualite]     (sans argument : tout)
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const serveur = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' });
await serveur.listen();
const nav = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } });
let echecs = 0;
const partie = process.argv[2];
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
  const etape = () => p.evaluate(() => document.body.dataset.etape), jusque = (x, ms = 9000) => p.waitForFunction((y) => document.body.dataset.etape === y, { timeout: ms }, x).then(() => true, () => false);
  /** Niveau moyen et crête réellement envoyés vers les haut-parleurs pendant ms. */
  const niveau = (ms) => p.evaluate(async (d) => {
    const s = window.jeu.son, a = s.contexte.createAnalyser(), b = new Float32Array(a.fftSize = 4096);
    s.sortie.connect(a);
    let somme = 0, n = 0, crete = 0;
    for (const t = performance.now(); performance.now() - t < d;) { a.getFloatTimeDomainData(b); for (const x of b) { somme += x * x; crete = Math.max(crete, Math.abs(x)); } n += b.length; await new Promise((r) => setTimeout(r, 60)); }
    s.sortie.disconnect(a);
    return { moyenne: +Math.sqrt(somme / n).toFixed(3), crete: +crete.toFixed(2) };
  }, ms);
  verifier('écran-titre, sans son avant une touche', await etape() === 'titre' && await p.evaluate(() => !window.jeu.son.contexte), await etape());
  const circuit = () => p.evaluate(() => [document.body.dataset.etape, window.jeu.piste.definition.cle, document.querySelector('.circuit[aria-pressed=true] strong').textContent, localStorage.getItem('paris-echo:circuit')]);
  let c;
  if (!partie || partie === 'course') {
  await clavier.press('ArrowRight'); await attendre(2500);
  c = await circuit();
  verifier('une flèche choisit Montmartre sans quitter le titre', c[0] === 'titre' && c[1] === 'montmartre' && c[2] === 'Montmartre' && c[3] === 'montmartre', c);
  await p.click('.circuit:first-child'); await attendre(800); c = await circuit();
  verifier('un clic sur une carte revient aux quais', c[0] === 'titre' && c[2] === 'Quais de Seine', c);
  await p.evaluate(() => document.activeElement.blur());
  await clavier.press('Enter');
  verifier('une touche lance l’introduction', await jusque('intro'), await etape());
  verifier('l’introduction s’enchaîne seule avec le compte à rebours', await jusque('decompte', 12000), await etape());
  await p.click('canvas', { delay: 20 });
  verifier('puis la course', await jusque('course'), await etape());
  let n = await niveau(1500);
  verifier('le son sort, sans saturer', n.moyenne > .004 && n.crete < 1, n);
  await clavier.press('KeyM'); await attendre(300); n = await niveau(300);
  verifier('M coupe tout', n.moyenne < .001 && await p.$eval('#muet', (x) => !x.hidden), n);
  await clavier.press('KeyM'); await attendre(300); n = await niveau(600);
  verifier('M rétablit le son', n.moyenne > .004, n);
  // Course avancée d'un trait jusqu'à l'arrivée
  await p.evaluate(() => { const j = window.jeu; j.automatique = true; for (let i = 0; i < 60 * 260 && j.etape === 'course'; i++) j.mettreAJour(1 / 60); j.automatique = false; });
  verifier('arrivée au ralenti', await etape() === 'arrivee', await etape());
  await clavier.press('KeyW'); await attendre(100);
  verifier('une touche de conduite ne coupe pas l’arrivée', await etape() === 'arrivee', await etape());
  verifier('puis replay avec les 4 échos', await jusque('replay') && await p.evaluate(() => window.jeu.course.echos.length) === 4, await etape());
  n = await niveau(3000);
  verifier('les 5 couches jouent, sans saturer', n.moyenne > .02 && n.crete < 1, n);
  await clavier.press('Enter'); await attendre(150);
  verifier('une touche passe le replay et montre les résultats', await etape() === 'resultats' && await p.$eval('#fin', (x) => !x.hidden), await etape());
  await clavier.press('Enter'); await attendre(150);
  verifier('Rejouer va droit au compte à rebours', await etape() === 'decompte' && await p.$eval('#fin', (x) => x.hidden), await etape());
  await clavier.press('Escape'); await attendre(150);
  await p.focus('#volume-musique'); await clavier.press('ArrowLeft'); await attendre(100);
  const v = await p.evaluate(() => [document.getElementById('volume-musique').value, JSON.parse(localStorage.getItem('paris-echo:son'))]);
  verifier('le volume se règle au clavier et reste mémorisé', v[0] === '60' && v[1].musique === .6 && v[1].effets === .75, v);
  await p.click('#reprendre'); await jusque('course');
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
  }
  // Montmartre : sa course et ses temps à lui
  if (!partie || partie === 'circuits') {
  const finir = () => p.evaluate(() => { const j = window.jeu; j.automatique = true; for (let i = 0; i < 60 * 260 && j.etape === 'course'; i++) j.mettreAJour(1 / 60); j.automatique = false; j.passerA('resultats'); });
  if (partie) { await p.click('#courir'); await attendre(700); await clavier.press('Enter'); await jusque('course'); await finir(); await attendre(300); await p.click('#menu'); await attendre(300); }
  else { await p.click('canvas'); await clavier.press('Escape'); await attendre(200); await p.click('#menu-pause'); await attendre(300); }
  await clavier.press('KeyD'); await attendre(1500); await p.click('#courir'); await attendre(700); await clavier.press('Enter'); await jusque('course');
  await finir();
  await attendre(300); await p.click('#menu'); await attendre(400);
  c = await p.evaluate(() => [document.body.dataset.etape, ...[...document.querySelectorAll('.circuit b')].map((x) => x.textContent)]);
  verifier('un meilleur temps par circuit, affiché sur les cartes', c[0] === 'titre' && c[1] !== '–' && c[2] !== '–' && c[1] !== c[2], c);
  // Périphérique : troisième carte, tunnel, résonance du moteur
  await p.click('.circuit:nth-child(3)'); await p.waitForFunction(() => window.jeu.piste.definition.cle === 'peripherique', { timeout: 30000 });
  await p.click('#courir'); await attendre(700); await clavier.press('Enter'); await jusque('course');
  const lieu = async (d) => { await p.evaluate((x) => { const j = window.jeu; j.replacer(x, 0); j.vehicule.vitesse = 60; }, d); await clavier.down('KeyW'); await attendre(900); const x = { resonance: await p.evaluate(() => +window.jeu.son.resonance.gain.value.toFixed(2)), ...await niveau(500) }; await clavier.up('KeyW'); return x; };
  const dehors = await lieu(80), tunnel = await lieu(690);
  verifier('le moteur résonne en tunnel et seulement là, sans saturer', dehors.resonance < .05 && tunnel.resonance > 1 && tunnel.crete < 1, { dehors, tunnel });
  }
  // Qualité : menu pause, mémoire, et passage automatique quand la cadence reste basse
  if (!partie || partie === 'qualite') {
  const adresse = `${serveur.resolvedUrls.local[0]}?ips`, pret = () => p.waitForFunction(() => document.getElementById('ips').textContent, { timeout: 40000 });
  await p.evaluate(() => localStorage.removeItem('paris-echo:qualite'));
  await p.goto(adresse); await pret();
  const etat = () => p.evaluate(() => ({ qualite: window.jeu.qualite, choix: document.querySelector('#qualites [aria-pressed=true]').textContent, garde: localStorage.getItem('paris-echo:qualite'), toile: window.jeu.rendu.gl.domElement.width }));
  // Cadence imposée à la surveillance, sans attendre que la machine fatigue
  const cadence = (ips, s) => p.evaluate(([f, d]) => { const R = window.jeu.rendu; for (let i = 0; i < f * d; i++) R.surveiller(1 / f); return window.jeu.qualite; }, [ips, s]);
  const q = [];
  await p.evaluate(() => { window.jeu.rendu.onQualite('moyenne'); });
  q.push(await cadence(18, 1.5), await cadence(18, 3));
  await p.evaluate(() => { window.jeu.rendu.onQualite('moyenne'); });
  q.push(await cadence(40, 4), await cadence(40, 4));
  verifier('à 18 images/s, passe seul en Éco ; à 40, en Basse puis en Éco', q.join() === 'moyenne,eco,basse,eco', q);
  await p.click('#courir'); await attendre(700); await clavier.press('Enter'); await jusque('course');
  await clavier.press('Escape'); await attendre(300);
  await p.screenshot({ path: 'captures/pause.png' });
  await p.click('[data-qualite=haute]'); await attendre(300); const haute = await etat();
  await p.click('[data-qualite=eco]'); await attendre(300); const eco = await etat();
  verifier('le menu pause change la qualité', haute.qualite === 'haute' && eco.qualite === 'eco' && eco.choix === 'Éco' && eco.toile < 1280 * .6, { haute, eco });
  verifier('un choix manuel ne bouge plus tout seul', await cadence(60, 25) === 'eco', (await etat()).qualite);
  await p.goto(adresse); await pret(); let e = await etat();
  verifier('le choix est gardé au rechargement', e.qualite === 'eco' && e.choix === 'Éco', e);
  await p.click('#courir'); await attendre(700); await clavier.press('Enter'); await jusque('course'); await clavier.press('Escape'); await attendre(300);
  await p.click('[data-qualite=auto]'); await attendre(300); e = await etat();
  verifier('Auto repart de la qualité moyenne', e.qualite === 'moyenne' && e.choix === 'Auto' && e.garde === 'auto', e);
  }
  verifier('aucune erreur dans la console', !erreurs.length, erreurs);
} finally { await nav.close(); await serveur.close(); }
process.exit(echecs ? 1 : 0);
