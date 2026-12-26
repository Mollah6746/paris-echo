import { Clavier } from './interface/clavier';
import { Jeu } from './jeu';

const el = (id: string) => document.getElementById(id)!;

function demarrer() {
  const jeu = new Jeu(el('jeu'));
  const clavier = new Clavier();
  const options = new URLSearchParams(location.search);
  jeu.commandes = () => clavier.lire();
  jeu.automatique = options.has('auto');

  let enPause = false, precedent = performance.now(), conduite = 0;
  const pause = (oui: boolean) => {
    enPause = oui;
    el('pause').hidden = !oui;
    if (oui) el('reprendre').focus();
  };
  clavier.onPause = () => pause(!enPause);
  clavier.onReplacer = () => { if (!enPause) jeu.replacer(); };
  el('reprendre').addEventListener('click', () => pause(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden && !jeu.automatique) pause(true); });

  const image = (t: number) => {
    const dt = Math.min((t - precedent) / 1000, 0.1);
    precedent = t;
    if (!enPause) {
      jeu.rendu.surveiller(dt);
      jeu.mettreAJour(dt);
      if (jeu.vehicule.vitesse > 5) conduite += dt;
      if (conduite > 9) el('aide').classList.add('efface');
    }
    jeu.dessiner(enPause ? 0 : dt);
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
