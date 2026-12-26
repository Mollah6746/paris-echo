import { CONFIG, type Qualite } from './config';
import { Clavier } from './interface/clavier';
import { ChoixCircuit } from './interface/circuits';
import { Jeu } from './jeu';
import { CIRCUITS } from './monde/piste';

const CLE_CIRCUIT = 'paris-echo:circuit';

const el = (id: string) => document.getElementById(id)!;

function demarrer() {
  const options = new URLSearchParams(location.search);
  const demandee = options.get('qualite') ?? '';
  let dernier: string | null = options.get('circuit');
  try { dernier ??= localStorage.getItem(CLE_CIRCUIT); } catch { /* stockage refusé */ }
  const jeu = new Jeu(el('jeu'), demandee in CONFIG.qualites ? demandee as Qualite : 'moyenne', CIRCUITS.find((c) => c.cle === dernier) ?? CIRCUITS[0], options.has('auto'));
  const clavier = new Clavier();
  const compteur = options.has('ips') ? el('ips') : null;
  if (compteur) compteur.hidden = false;
  // Qualité choisie dans l'adresse : on la respecte. Sinon, elle s'adapte à la machine.
  if (!(demandee in CONFIG.qualites)) {
    jeu.rendu.onQualite = (q) => jeu.changerQualite(q);
    type Batterie = EventTarget & { charging: boolean };
    void (navigator as unknown as { getBattery?: () => Promise<Batterie> }).getBattery?.().then((b) => b.addEventListener('chargingchange', () => { if (b.charging) jeu.rendu.remontees = 1; }));
  }
  let images = 0, depuis = performance.now();
  jeu.commandes = () => clavier.lire();
  jeu.demo.prudent = options.get('auto') === 'peloton';

  let enPause = false, precedent = performance.now(), conduite = 0;
  const pause = (oui: boolean) => {
    enPause = oui;
    el('pause').hidden = !oui;
    jeu.son.suspendre(oui);
    if (oui) el('reprendre').focus();
  };
  const enCourse = () => jeu.etape !== 'titre' && jeu.etape !== 'resultats';
  const recommencer = () => { pause(false); jeu.son.demarrer(); jeu.recommencer(); };
  el('recommencer').addEventListener('click', recommencer);
  el('rejouer').addEventListener('click', recommencer);
  clavier.onPause = () => { if (enPause) pause(false); else if (jeu.etape === 'replay') jeu.continuer(); else if (enCourse()) pause(true); };
  // Le navigateur n'autorise le son qu'après une touche ou un clic.
  const choix = new ChoixCircuit(el('circuits'), jeu.piste, (d) => {
    jeu.choisir(d);
    try { localStorage.setItem(CLE_CIRCUIT, d.cle); } catch { /* stockage refusé */ }
  });
  const menu = () => { pause(false); jeu.son.demarrer(); jeu.recommencer(); jeu.passerA('titre'); choix.actualiser(); };
  el('menu').addEventListener('click', menu);
  el('menu-pause').addEventListener('click', menu);
  el('courir').addEventListener('click', () => continuer(false));
  const continuer = (conduite: boolean, sens = 0) => { if (jeu.etape === 'titre' && (sens || choix.occupe)) { if (sens) choix.voisin(sens); return; } if (enPause || jeu.automatique) return; jeu.son.demarrer(); jeu.continuer(conduite); };
  clavier.onTouche = continuer;
  addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button, input, label')) continuer(false); });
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
  son.onChange = () => { el('muet').hidden = !son.reglages.coupe; el('couper').textContent = son.reglages.coupe ? 'Rétablir le son (M)' : 'Couper le son (M)'; };
  son.onChange();
  clavier.onSon = silence;
  el('couper').addEventListener('click', silence);
  clavier.onReplacer = () => { if (!enPause && jeu.etape === 'course') jeu.replacer(); };
  el('reprendre').addEventListener('click', () => pause(false));
  document.addEventListener('visibilitychange', () => { if (jeu.automatique) return; if (document.hidden && enCourse()) pause(true); else if (!enPause) jeu.son.suspendre(document.hidden); });
  // Fenêtre à l'arrière-plan : on met en pause, et on laisse le processeur graphique tranquille.
  addEventListener('blur', () => { if (!jeu.automatique && enCourse()) pause(true); });
  // Écran-titre ou résultats laissés ouverts sans rien toucher : 10 images/s suffisent, la machine se repose.
  let imagesPause = 0, prochaine = 0, dernierGeste = performance.now();
  for (const g of ['keydown', 'pointerdown', 'pointermove', 'focus']) addEventListener(g, () => { dernierGeste = performance.now(); });
  const repos = (t: number) => !jeu.automatique && !enCourse() && t - dernierGeste > CONFIG.rendu.delaiRepos * 1000;
  addEventListener('resize', () => { imagesPause = 0; });

  const image = (t: number) => {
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
      if (conduite > 9) el('aide').classList.add('efface');
    }
    jeu.dessiner(enPause ? 0 : dt);
    images++;
    if (compteur && t - depuis > 500) {
      compteur.textContent = `${Math.round((images * 1000) / (t - depuis))} images/s, GPU ${jeu.rendu.tempsGpu.toFixed(1)} ms, définition ${Math.round(jeu.rendu.echelle * jeu.rendu.qualite.densitePixelsMax * 100)} %, qualité ${jeu.qualite}`;
      images = 0; depuis = t;
    }
  };
  // ?tour=5 : la démonstration avance d'un trait jusqu'au tour voulu (mesures).
  const vise = Number(options.get('tour'));
  if (jeu.automatique && vise > 1) for (let i = 0; i < 60 * 300 && jeu.course.tour < vise; i++) jeu.mettreAJour(1 / 60);
  precedent = performance.now();

  // ?manuel : la boucle est pilotée par l'outil de captures.
  if (options.has('manuel') || compteur) (window as unknown as { jeu: Jeu }).jeu = jeu;
  if (!options.has('manuel')) jeu.rendu.gl.setAnimationLoop(image);
}

try {
  demarrer();
} catch (e) {
  console.error(e);
  const p = el('erreur');
  p.hidden = false;
  p.textContent = 'Le jeu n’a pas pu démarrer. Vérifiez que l’accélération graphique (WebGL) est activée dans votre navigateur.';
}
