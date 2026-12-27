// Version en ligne servie dans un sous-dossier, comme sur GitHub Pages (casse respectée, 404 ailleurs) :
// chargement, course au clavier et au doigt, lien de partage, messages d'échec, absence des outils d'essai.
//   npm run livraison, ou node outils/livraison.mjs [course|partage|echecs] une fois les deux versions prêtes     (captures dans captures/livraison-*.png)
import { createServer } from 'node:http';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const partie = process.argv[2], fait = (n) => !partie || partie === n;
const BASE = '/paris-echo/', TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const lister = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
const contenu = (d) => new Map(lister(d).map((f) => [f.slice(d.length + 1).replaceAll('\\', '/'), readFileSync(f)]));
const enLigne = contenu('dist'), essai = contenu('dist-essai');
let version = enLigne, lenteur = 0, bloque = null;
const absents = [];
const serveur = createServer(async (q, r) => {
  const chemin = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  const nom = chemin.startsWith(BASE) ? chemin.slice(BASE.length) || 'index.html' : null, f = nom && version.get(nom);
  if (lenteur && nom?.endsWith('.js')) await new Promise((x) => setTimeout(x, lenteur));
  if (!f || (bloque && bloque.test(nom))) { if (!bloque) absents.push(chemin); r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(nom)] ?? 'application/octet-stream' }); r.end(f);
}).listen(0);
await new Promise((r) => serveur.once('listening', r));
const origine = `http://localhost:${serveur.address().port}`, adresse = origine + BASE;

const nav = await puppeteer.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), headless: true, protocolTimeout: 90000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let echecs = 0;
const verifier = (nom, ok, detail = '') => { if (!ok) echecs++; console.log(ok ? 'ok   ' : 'ÉCHEC', nom, '|', JSON.stringify(detail)); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms)), erreurs = [], dehors = [];
const PC = { width: 1280, height: 720 }, TEL = { width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const ouvrir = async (suite = '', { vue = PC, avant, pret = true } = {}) => {
  const c = await nav.createBrowserContext(), p = await c.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => ['error', 'warn'].includes(m.type()) && erreurs.push(m.text().slice(0, 300)));
  p.on('request', (q) => { if (!/^(data|blob):/.test(q.url()) && !q.url().startsWith(origine)) dehors.push(q.url()); });
  await p.setViewport(vue);
  if (avant) await p.evaluateOnNewDocument(avant);
  await p.goto(adresse + suite, { waitUntil: 'domcontentloaded' });
  if (pret) await p.waitForFunction(() => document.getElementById('chargement').className === 'fini', { timeout: 80000 });
  return p;
};
const vitesse = (p) => p.evaluate(() => Number(document.getElementById('vitesse').textContent)), etape = (p) => p.evaluate(() => document.body.dataset.etape);
const probleme = async (p, nom, attendu) => {
  await p.waitForFunction(() => document.getElementById('chargement').className === 'erreur', { timeout: 40000 });
  await attendre(300);
  const t = await p.evaluate(() => document.getElementById('probleme-titre').innerText);
  verifier(nom, attendu.test(t), t);
  erreurs.length = 0;
};
mkdirSync('captures', { recursive: true });
try {
  // Fichiers
  const texte = [...enLigne].filter(([n]) => /\.(js|css|html)$/.test(n)).map(([, f]) => f.toString()).join('\n'), textes = [...essai].filter(([n]) => n.endsWith('.js')).map(([, f]) => f.toString()).join('\n');
  const OUTILS = ['peloton', 'manuel', 'images/s, GPU', 'piloter', 'window,{jeu'];
  verifier('outils d’essai et pilote absents', OUTILS.every((m) => !texte.includes(m)), OUTILS.filter((m) => texte.includes(m)));
  verifier('ces mêmes traces existent bien dans la version d’essai', OUTILS.every((m) => textes.includes(m)), OUTILS.filter((m) => !textes.includes(m)));
  const html = enLigne.get('index.html').toString(), meta = (n) => html.match(new RegExp(`<meta (?:property|name)="${n}" content="([^"]*)"`))?.[1];
  const apercu = enLigne.get('apercu.jpg'), i = apercu.findIndex((x, k) => x === 0xff && (apercu[k + 1] === 0xc0 || apercu[k + 1] === 0xc2));
  const taille = [apercu.readUInt16BE(i + 7), apercu.readUInt16BE(i + 5)];
  verifier('aperçu 1200x630, moins de 300 Ko, adresse complète', taille.join() === '1200,630' && apercu.length < 3e5 && /^https:\/\/.+\/apercu\.jpg$/.test(meta('og:image')) && !html.includes('__ADRESSE__'), [taille, apercu.length, meta('og:image'), meta('og:title'), meta('og:description')]);

  if (fait('course')) {
  // Chargement ralenti, puis course au clavier ; les options d'essai doivent rester sans effet
  lenteur = 1500;
  const p = await ouvrir('?auto=peloton&ips&manuel&circuit=montmartre', { pret: false });
  await attendre(1300); await p.screenshot({ path: 'captures/livraison-chargement.png' });
  await p.waitForFunction(() => document.getElementById('chargement').className === 'fini', { timeout: 80000 });
  lenteur = 0; await attendre(1200);
  verifier('options d’essai sans effet', await p.evaluate(() => !document.getElementById('ips') && !window.jeu?.course && window.photo?.actif === undefined && document.body.dataset.etape === 'titre'), await etape(p));
  await p.keyboard.press('Enter'); await attendre(1500); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.body.dataset.etape === 'course', { timeout: 30000 });
  await p.keyboard.down('ArrowUp'); await attendre(3000);
  verifier('la course part au clavier', await vitesse(p) > 60, await vitesse(p));
  await p.close();

  // Téléphone
  const t = await ouvrir('', { vue: TEL });
  await attendre(900); await t.screenshot({ path: 'captures/livraison-telephone.png' });
  await t.tap('#titre button'); await attendre(1500); await t.touchscreen.tap(420, 120);
  await t.waitForFunction(() => document.body.dataset.etape === 'course', { timeout: 30000 }); await attendre(3500);
  verifier('la course part au doigt', await vitesse(t) > 40, await vitesse(t));
  await t.close();

  }
  if (fait('partage')) {
  // Lien de partage : produit par la version d'essai (le pilote finit la course), ouvert dans la version en ligne
  version = essai;
  const e = await ouvrir('?ips&qualite=eco');
  await e.waitForFunction(() => window.jeu);
  await e.evaluate(() => { const j = window.jeu; j.passerA('course'); j.automatique = true; for (let i = 0; i < 60 * 260 && j.etape !== 'arrivee'; i++) j.mettreAJour(1 / 60); j.automatique = false; j.passerA('resultats'); });
  await attendre(300); await e.click('#partager'); await e.click('#partage-nom'); await e.keyboard.type('Zoé');
  const lien = await e.evaluate(() => document.getElementById('partage-lien').value);
  await e.close(); version = enLigne;
  verifier('le lien garde le sous-dossier', lien.startsWith(`${adresse}#temps=quais.`), lien);
  const r = await ouvrir(lien.slice(adresse.length));
  const vu = await r.evaluate(() => document.body.innerText);
  await attendre(900); await r.screenshot({ path: 'captures/livraison-partage.png' });
  verifier('le lien ouvre le défi de Zoé', /Zoé/.test(vu), vu.match(/.*Zoé.*/)?.[0]);
  await r.close();
  }
  verifier('aucune erreur dans la console', !erreurs.length, erreurs.slice(0, 5));
  verifier('aucun fichier introuvable', !absents.filter((x) => x !== '/favicon.ico').length, absents);
  verifier('aucune requête vers un autre site', !dehors.length, dehors);

  if (fait('echecs')) {
  // Messages d'échec
  const sans = await ouvrir('', { pret: false, avant: () => { HTMLCanvasElement.prototype.getContext = () => null; } });
  await probleme(sans, 'sans WebGL 2', /ne peut pas afficher/); await sans.screenshot({ path: 'captures/livraison-erreur.png' });
  await sans.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await attendre(300);
  await sans.screenshot({ path: 'captures/livraison-erreur-debout.png' }); await sans.close();
  for (const [nom, motif] of [['jeu injoignable', /main-.*js$/], ['démarrage injoignable', /index-.*js$/]]) { bloque = motif; const x = await ouvrir('', { pret: false }); await probleme(x, nom, /pas pu être téléchargé/); await x.close(); bloque = null; }
  const perdu = await ouvrir();
  await perdu.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await probleme(perdu, 'carte graphique interrompue', /interrompu/); await perdu.close();
  // Un vieux navigateur échoue sur une écriture qu'il ne connaît pas : on glisse du code illisible dans l'un puis l'autre fichier
  for (const [nom, motif] of [['navigateur trop ancien pour le démarrage', /index-.*js$/], ['navigateur trop ancien pour le jeu', /main-.*js$/]]) {
    version = new Map([...enLigne].map(([n, f]) => [n, motif.test(n) ? Buffer.concat([f, Buffer.from('\nlet = = 1;')]) : f]));
    const x = await ouvrir('', { pret: false }); await probleme(x, nom, /trop ancien/); await x.close(); version = enLigne;
  }
  }
  const poids = [...enLigne.values()].reduce((s, f) => s + f.length, 0);
  console.log(`Poids total : ${(poids / 1e6).toFixed(2)} Mo dans dist (${enLigne.size} fichiers), dont`, [...enLigne].map(([n]) => `${n} ${(statSync(`dist/${n}`).size / 1e3).toFixed(1)} ko`).join(', '));
} finally { await nav.close(); serveur.close(); }
console.log(echecs ? `${echecs} échec(s)` : 'tout est bon');
process.exit(echecs ? 1 : 0);
