import { CONFIG, type Qualite } from './config';
import { echouer } from './interface/chargement';
import { calmer, CONFORT } from './coeur/confort';
import { depuisAncre } from './course/partage';
import { Clavier } from './interface/clavier';
import { ChoixCircuit } from './interface/circuits';
import { EcranGarage } from './interface/garage';
import { EcranEpreuves } from './interface/epreuves';
import { FenetrePartage } from './interface/partager';
import { ModePhoto } from './interface/photo';
import { EcranStatistiques } from './interface/statistiques';
import { telephone } from './coeur/appareil';
import { ReglagesDirection } from './interface/direction';
import { declarerApplication, garderPage, pleinEcran, surveillerOrientation, veiller } from './interface/orientation';
import { Manette, type EcranManette } from './interface/manette';
import { Tactile } from './interface/tactile';
import { Jeu, type Epreuve } from './jeu';
import { CIRCUITS } from './monde/piste';
import { Choix } from './voiture/choix';

const CLE_CIRCUIT = 'paris-echo:circuit', CLE_QUALITE = 'paris-echo:qualite';
const NOMS: Record<Qualite, string> = { eco: 'Éco', basse: 'Basse', moyenne: 'Moyenne', haute: 'Haute' };
const estQualite = (q: string | null): q is Qualite => !!q && Object.hasOwn(CONFIG.qualites, q);

const el = (id: string) => document.getElementById(id)!;

export function demarrer() {
  // Réglages par l'adresse, pilote automatique et compteur : pour les essais seulement, absents de la version en ligne
  const options = new URLSearchParams(__ESSAI__ ? location.search : ''), pilote = __ESSAI__ && options.has('auto'), manuel = __ESSAI__ && options.has('manuel');
  let dernier: string | null = __ESSAI__ ? options.get('circuit') : null;
  // Qualité : l'adresse d'abord, puis le choix du menu pause ; sinon elle s'adapte à la machine.
  let choisie: string | null = __ESSAI__ ? options.get('qualite') : null;
  try { choisie ??= localStorage.getItem(CLE_QUALITE); } catch { /* stockage refusé */ }
  try { dernier ??= localStorage.getItem(CLE_CIRCUIT); } catch { /* stockage refusé */ }
  // Un téléphone commence plus léger ; s'il est à l'aise, la qualité remonte d'elle-même.
  const depart: Qualite = telephone() ? 'basse' : 'moyenne';
  const jeu = new Jeu(el('jeu'), estQualite(choisie) ? choisie : depart, new Choix(!pilote, options), CIRCUITS.find((c) => c.cle === dernier) ?? CIRCUITS[0], pilote);
  const clavier = new Clavier(), tactile = new Tactile(), manette = new Manette();
  let compteur: HTMLElement | null = null;
  if (__ESSAI__ && options.has('ips')) {
    compteur = document.createElement('p');
    compteur.id = 'ips';
    compteur.style.cssText = 'position:absolute;top:14px;left:50%;translate:-50% 0;font-size:14px;background:#050918c4;padding:4px 10px';
    el('jeu').append(compteur);
  }
  let imagesPause = 0;
  const boutons = [...document.querySelectorAll<HTMLButtonElement>('#qualites button')];
  const montrerQualite = () => {
    const auto = !!jeu.rendu.onQualite;
    for (const b of boutons) b.setAttribute('aria-pressed', String(b.dataset.qualite === (auto ? 'auto' : jeu.qualite)));
    el('qualite-aide').textContent = auto ? `S’adapte à votre machine. En ce moment : ${NOMS[jeu.qualite]}.` : jeu.qualite === 'eco' ? 'Conseillée sur batterie.' : '';
  };
  const changerQualite = (q: Qualite) => { if (q !== jeu.qualite) jeu.changerQualite(q); imagesPause = 0; montrerQualite(); };
  const automatique = () => { jeu.rendu.onQualite = changerQualite; };
  if (!estQualite(choisie)) automatique();
  montrerQualite();
  for (const b of boutons) b.addEventListener('click', () => {
    const q = b.dataset.qualite!;
    if (estQualite(q)) { jeu.rendu.onQualite = null; changerQualite(q); } else { automatique(); jeu.rendu.remontees = 1; changerQualite(depart); }
    try { localStorage.setItem(CLE_QUALITE, q); } catch { /* stockage refusé */ }
  });
  // Chargeur rebranché : en automatique, on retente aussitôt la qualité moyenne.
  type Batterie = EventTarget & { charging: boolean };
  void (navigator as unknown as { getBattery?: () => Promise<Batterie> }).getBattery?.().then((b) => b.addEventListener('chargingchange', () => {
    if (b.charging && jeu.rendu.onQualite) { jeu.rendu.remontees = 1; changerQualite('moyenne'); }
  }));
  let images = 0, depuis = performance.now();
  jeu.commandes = () => (manette.active ? manette : tactile.actif ? tactile : clavier).lire();
  manette.voiture = () => jeu.vehicule;
  tactile.voiture = () => jeu.vehicule;
  const direction = new ReglagesDirection(tactile);
  if (__ESSAI__) jeu.demo.prudent = options.get('auto') === 'peloton';

  /** `debout` : téléphone à la verticale, le jeu attend qu'on le tourne. */
  let enPause = false, debout = false, precedent = performance.now(), conduite = 0;
  const pause = (oui: boolean) => {
    enPause = oui;
    tactile.relacher();
    if (oui) manette.arreterVibrations();
    el('pause').hidden = !oui;
    jeu.son.suspendre(oui);
    if (oui) el('reprendre').focus();
  };
  const enCourse = () => jeu.etape !== 'titre' && jeu.etape !== 'resultats' && jeu.etape !== 'garage';
  const photo = new ModePhoto(jeu);
  /** Photo possible pendant la course (menu pause), le replay et les résultats. */
  const photographier = () => {
    if (photo.actif || !['course', 'arrivee', 'replay', 'resultats'].includes(jeu.etape)) return;
    const revenir = enPause || jeu.etape === 'course';
    jeu.son.suspendre(true);
    photo.ouvrir(() => { imagesPause = 0; precedent = performance.now(); if (revenir) pause(true); else jeu.son.suspendre(false); });
  };
  el('photo-pause').addEventListener('click', photographier);
  el('photo-fin').addEventListener('click', photographier);
  const recommencer = () => { pause(false); jeu.son.demarrer(); jeu.recommencer(); };
  el('recommencer').addEventListener('click', recommencer);
  el('rejouer').addEventListener('click', recommencer);
  clavier.onPause = () => { if (photo.actif) photo.fermer(); else if (jeu.etape === 'garage') fermerGarage(); else if (enPause) pause(false); else if (jeu.etape === 'replay') jeu.continuer(); else if (enCourse()) pause(true); };
  // Le navigateur n'autorise le son qu'après une touche ou un clic.
  const choix = new ChoixCircuit(el('circuits'), jeu.piste, (d) => {
    jeu.choisir(d);
    try { localStorage.setItem(CLE_CIRCUIT, d.cle); } catch { /* stockage refusé */ }
  });
  const menu = () => { pause(false); jeu.son.demarrer(); jeu.retournerAuTitre(); choix.suivre(jeu.piste); epreuves.actualiser(); };
  el('menu').addEventListener('click', menu);
  el('menu-pause').addEventListener('click', menu);
  const garder = garderPage(() => enCourse() && tactile.actif, () => { if (!enPause) pause(true); });
  /** Au doigt, avant une course : plein écran, puis le capteur si l'on conduit en inclinant. */
  const preparer = (partir: () => void) => {
    if (!tactile.actif) { partir(); return; }
    pleinEcran();
    garder();
    veiller();
    jeu.son.demarrer();
    if (tactile.aPreparer && !manette.active) void direction.changer('incliner').then(partir); else partir();
  };
  const lancer = (e: Epreuve) => preparer(() => engager(e));
  const engager = (e: Epreuve) => {
    if (jeu.etape !== 'titre' || choix.occupe) return;
    jeu.son.demarrer();
    choix.occupe = true;
    verifierSon();
    el('choix').classList.add('occupe');
    // Le bouton réagit d'abord, le décor se construit ensuite
    requestAnimationFrame(() => setTimeout(() => { jeu.engager(e); choix.suivre(jeu.piste); choix.occupe = false; el('choix').classList.remove('occupe'); }, 0));
  };
  const epreuves = new EcranEpreuves(jeu, lancer), partage = new FenetrePartage(jeu), stats = new EcranStatistiques(jeu.historique);
  jeu.onImage = () => {
    epreuves.mettreAJour();
    if (!tactile.actif) return;
    tactile.jauge(jeu.vehicule.nitro, jeu.vehicule.nitroActive);
    if (jeu.enDecompte) tactile.capteur.recentrer();
  };
  jeu.onCourse = () => epreuves.noter();
  jeu.onResultats = () => epreuves.conclure();
  epreuves.recevoir(depuisAncre(location.hash));
  // Lien ouvert dans un onglet où le jeu tourne déjà
  addEventListener('hashchange', () => { const p = depuisAncre(location.hash); if (p) epreuves.recevoir(p); });
  el('partager').addEventListener('click', () => partage.ouvrir());
  el('ouvrir-stats').addEventListener('click', () => { if (jeu.etape === 'titre') stats.ouvrir(); });
  el('bouton-pause').addEventListener('click', () => { if (!enPause && enCourse()) pause(true); });
  el('replacer').addEventListener('click', () => { pause(false); if (jeu.etape === 'course') jeu.replacer(); });
  const calme = el('calme') as HTMLInputElement;
  calme.checked = CONFORT.calme;
  calme.addEventListener('change', () => { calmer(calme.checked); imagesPause = 0; });
  // Sur iPhone, le son ne peut démarrer qu'au doigt levé
  for (const g of ['pointerup', 'touchend', 'keydown'] as const) addEventListener(g, () => { if (jeu.son.contexte && jeu.son.contexte.state !== 'running') jeu.son.demarrer(); });
  const ouvrirGarage = () => { if (jeu.etape !== 'titre' || choix.occupe) return; jeu.son.demarrer(); jeu.entrerGarage(); garage.actualiser(); (document.activeElement as HTMLElement | null)?.blur(); };
  const fermerGarage = () => { if (jeu.etape !== 'garage') return; jeu.sortirGarage(); (document.activeElement as HTMLElement | null)?.blur(); };
  const garage = new EcranGarage(jeu, fermerGarage);
  el('ouvrir-garage').addEventListener('click', ouvrirGarage);
  clavier.onLettre = (l) => {
    if (photo.actif) { if (l === 'h') photo.cacherPanneau(); return true; }
    if (l === 'g' && jeu.etape === 'titre') { ouvrirGarage(); return true; }
    if (l === 'p') { photographier(); return photo.actif; }
    return false;
  };
  el('courir').addEventListener('click', () => preparer(() => { verifierSon(); continuer(false); }));
  const continuer = (conduite: boolean, sens = 0) => { if (photo.actif) return; if (jeu.etape === 'garage') { if (sens) garage.voisine(sens); return; } if (jeu.etape === 'titre' && (sens || choix.occupe)) { if (sens) choix.voisin(sens); return; } if (enPause || jeu.automatique) return; jeu.son.demarrer(); jeu.continuer(conduite); };
  clavier.onTouche = continuer;
  // Au doigt, l'écran-titre ne démarre que par ses boutons : on peut y toucher sans rien lancer
  addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button, input, label, dialog, #garage, #choix') && !(e.pointerType === 'touch' && jeu.etape === 'titre')) continuer(false); });
  const son = jeu.son, reglage = (nom: 'musique' | 'effets') => {
    const c = el(`volume-${nom}`) as HTMLInputElement, ecrire = () => { el(`volume-${nom}-texte`).textContent = `${c.value} %`; };
    c.value = String(Math.round(son.reglages[nom] * 100));
    c.addEventListener('input', () => { ecrire(); son.changer({ [nom]: Number(c.value) / 100 }); });
    ecrire();
  };
  if (!jeu.automatique) setTimeout(() => jeu.son.preparer(), 300);
  reglage('musique');
  reglage('effets');
  const silence = () => son.changer({ coupe: !son.reglages.coupe });
  son.onChange = () => { el('muet').hidden = !son.reglages.coupe; el('couper').textContent = (son.reglages.coupe ? 'Rétablir le son' : 'Couper le son') + (tactile.actif ? '' : ' (M)'); };
  son.onChange();
  clavier.onSon = silence;
  el('couper').addEventListener('click', silence);
  clavier.onReplacer = () => { if (!enPause && !photo.actif && jeu.etape === 'course') jeu.replacer(); };
  el('reprendre').addEventListener('click', () => pause(false));
  document.addEventListener('visibilitychange', () => { if (jeu.automatique || photo.actif) return; if (document.hidden && enCourse()) pause(true); else if (!enPause) jeu.son.suspendre(document.hidden || debout); if (!document.hidden && tactile.actif && enCourse()) veiller(); });
  // Fenêtre à l'arrière-plan : on met en pause, et on laisse le processeur graphique tranquille.
  addEventListener('blur', () => { if (!jeu.automatique && !photo.actif && enCourse()) pause(true); });
  // Écran-titre ou résultats laissés ouverts sans rien toucher : 10 images/s suffisent, la machine se repose.
  let prochaine = 0, dernierGeste = performance.now();
  for (const g of ['keydown', 'pointerdown', 'pointermove', 'focus']) addEventListener(g, () => { dernierGeste = performance.now(); });
  const repos = (t: number) => !jeu.automatique && !enCourse() && t - dernierGeste > CONFIG.rendu.delaiRepos * 1000;
  addEventListener('resize', () => { imagesPause = 0; });

  const ecranManette = (): EcranManette => {
    const d = [...document.querySelectorAll('dialog')].filter((x) => x.open).at(-1);
    if (d) return { menu: d, retour: d.id === 'tourner' ? undefined : () => d.close() };
    if (photo.actif) {
      const cache = document.body.classList.contains('sans-panneau');
      return { menu: cache ? null : el('photo-panneau'), premier: 'photo-prendre', retour: () => photo.fermer(), tourner: (x, y) => photo.orbiter(x, y) };
    }
    if (enPause) return { menu: el('pause'), premier: 'reprendre', retour: () => pause(false) };
    if (jeu.etape === 'garage') return { menu: el('garage'), retour: () => fermerGarage(), voisin: (s) => garage.voisine(s), tourner: (x, y) => jeu.tournerGarage(x, y) };
    if (jeu.etape === 'resultats') return { menu: el('fin'), premier: 'rejouer', retour: menu };
    if (jeu.etape === 'titre') return { menu: el('jeu'), premier: 'courir', voisin: (s) => { if (!choix.occupe) choix.voisin(s); } };
    return { menu: null };
  };
  manette.ecran = ecranManette;
  manette.onPrendre = () => { tactile.relacher(); conduite = 0; el('aide-manette').classList.remove('efface'); };
  manette.onPause = () => {
    if (document.querySelector('dialog[open]') || photo.actif) return;
    if (jeu.etape === 'titre') el('courir').click(); else if (jeu.etape === 'garage') fermerGarage(); else if (enPause) pause(false); else if (jeu.etape === 'replay') continuer(false); else if (enCourse()) pause(true);
  };
  manette.onValider = () => { if (photo.actif) photo.cacherPanneau(); else if (jeu.etape !== 'course' && jeu.etape !== 'decompte' && !(jeu.etape === 'arrivee' && jeu.tempsEtape < 1.5)) continuer(false); };
  // Pour certains navigateurs, un bouton de manette n'autorise pas le son
  const verifierSon = () => { if (manette.active) setTimeout(() => { if (manette.active && !enPause && jeu.son.contexte?.state !== 'running') manette.avertir('Pour le son, appuyez sur une touche ou touchez l’écran'); }, 1200); };
  manette.onReplacer = () => clavier.onReplacer();
  manette.onDebranchee = () => { if (!enPause && !photo.actif && enCourse()) pause(true); };
  jeu.onSecousse = (ms, fort, faible) => { if (jeu.etape === 'course' || jeu.etape === 'arrivee') manette.secouer(ms, fort, faible); };

  surveillerOrientation((oui) => {
    debout = oui;
    tactile.relacher();
    imagesPause = 0;
    jeu.son.suspendre(oui || enPause || photo.actif || document.hidden);
    if (!oui && !enPause && !photo.actif) jeu.reprendreCourse();
  });
  declarerApplication();

  const image = (t: number) => {
    const geste = manette.suivre(t);
    if (geste) dernierGeste = t;
    if (manette.active && !enPause && !debout && !photo.actif && jeu.etape === 'course') manette.ronronner(t, jeu.vehicule);
    if (debout) { precedent = t; return; }
    if (photo.actif) { precedent = t; photo.dessiner(); return; }
    // En pause, l'image est fixe : inutile de la redessiner. À l'arrière-plan, 10 images/s suffisent.
    if (!enPause) imagesPause = 0;
    else if (++imagesPause > 3) { precedent = t; return; }
    if (!document.hasFocus() || repos(t)) { if (t < prochaine) return; prochaine = t + 100; }
    // Après un chargement lent, la première image peut être datée d'avant `precedent`.
    const dt = Math.max(0, Math.min((t - precedent) / 1000, 0.1));
    const avantImage = precedent;
    precedent = t;
    if (!enPause) {
      if (document.hasFocus() && !repos(t)) jeu.rendu.surveiller((t - avantImage) / 1000);
      jeu.mettreAJour(dt);
      if (jeu.etape === 'titre') choix.dessiner(dt);
      if (jeu.vehicule.vitesse > 5) conduite += dt;
      if (conduite > 9) { el('aide').classList.add('efface'); el('aide-manette').classList.add('efface'); }
    }
    jeu.dessiner(enPause ? 0 : dt);
    images++;
    if (__ESSAI__ && compteur && t - depuis > 500) {
      compteur.textContent = `${Math.round((images * 1000) / (t - depuis))} images/s, GPU ${jeu.rendu.tempsGpu.toFixed(1)} ms, définition ${Math.round(jeu.rendu.echelle * jeu.rendu.qualite.densitePixelsMax * 100)} %, qualité ${NOMS[jeu.qualite].toLowerCase()}`;
      images = 0; depuis = t;
    }
  };
  // ?tour=5 : la démonstration avance d'un trait jusqu'au tour voulu (mesures).
  if (__ESSAI__ && pilote) for (let i = 0, vise = Number(options.get('tour')); i < 60 * 300 && jeu.course.tour < vise; i++) jeu.mettreAJour(1 / 60);
  precedent = performance.now();

  // ?manuel : la boucle est pilotée par l'outil de captures.
  if (__ESSAI__ && (manuel || compteur)) Object.assign(window, { jeu: Object.assign(jeu, { avancer(s: number) { for (let i = 0; i < s * 60; i++) jeu.mettreAJour(1 / 60); } }), photo });
  if (!manuel) jeu.rendu.gl.setAnimationLoop(image);
  // La carte graphique a lâché (mémoire pleine, mise en veille) : on le dit au lieu de laisser une image figée
  jeu.rendu.gl.domElement.addEventListener('webglcontextlost', () => { jeu.rendu.gl.setAnimationLoop(null); jeu.son.suspendre(true); echouer('interrompu'); });
}
