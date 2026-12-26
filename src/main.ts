import { CONFIG, type Qualite } from './config';
import { Clavier } from './interface/clavier';
import { Jeu } from './jeu';

const el = (id: string) => document.getElementById(id)!;

function demarrer() {
  const options = new URLSearchParams(location.search);
  const demandee = options.get('qualite') ?? '';
  const jeu = new Jeu(el('jeu'), demandee in CONFIG.qualites ? demandee as Qualite : 'moyenne', options.has('auto'));
  const clavier = new Clavier();
  const compteur = options.has('ips') ? el('ips') : null;
  if (compteur) compteur.hidden = false;
  let images = 0, depuis = performance.now();
  jeu.commandes = () => clavier.lire();
  jeu.demo.prudent = options.get('auto') === 'peloton';

  let enPause = false, precedent = performance.now(), conduite = 0;
  const pause = (oui: boolean) => {
    enPause = oui;
    el('pause').hidden = !oui;
    if (oui) el('reprendre').focus();
  };
  const recommencer = () => { pause(false); jeu.recommencer(); };
  el('recommencer').addEventListener('click', recommencer);
  el('rejouer').addEventListener('click', recommencer);
  clavier.onPause = () => { if (el('fin').hidden) pause(!enPause); };
  clavier.onReplacer = () => { if (!enPause && jeu.course.phase !== 'fin') jeu.replacer(); };
  el('reprendre').addEventListener('click', () => pause(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden && !jeu.automatique) pause(true); });

  const image = (t: number) => {
    // Après un chargement lent, la première image peut être datée d'avant `precedent`.
    const dt = Math.max(0, Math.min((t - precedent) / 1000, 0.1));
    precedent = t;
    if (!enPause) {
      jeu.rendu.surveiller(dt);
      jeu.mettreAJour(dt);
      if (jeu.vehicule.vitesse > 5) conduite += dt;
      if (conduite > 9) el('aide').classList.add('efface');
    }
    jeu.dessiner(enPause ? 0 : dt);
    images++;
    if (compteur && t - depuis > 500) {
      compteur.textContent = `${Math.round((images * 1000) / (t - depuis))} images/s, GPU ${jeu.rendu.tempsGpu.toFixed(1)} ms, définition ${Math.round(jeu.rendu.echelle * 100)} %`;
      images = 0; depuis = t;
    }
  };
  // ?manuel : la boucle est pilotée par l'outil de captures.
  if (options.has('manuel')) (window as unknown as { jeu: Jeu }).jeu = jeu;
  else jeu.rendu.gl.setAnimationLoop(image);
}

try {
  demarrer();
} catch (e) {
  console.error(e);
  const p = el('erreur');
  p.hidden = false;
  p.textContent = 'Le jeu n’a pas pu démarrer. Vérifiez que l’accélération graphique (WebGL) est activée dans votre navigateur.';
}
