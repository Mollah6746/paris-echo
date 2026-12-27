/** Écran de chargement et messages d'échec. Le balisage est dans index.html : il s'affiche avant tout le reste. */
const el = (id: string) => document.getElementById(id)!;

const PROBLEMES = {
  affichage: ['Cet appareil ne peut pas afficher le jeu', 'Paris Écho dessine sa ville avec WebGL 2, qui manque ou est désactivé ici. Mettez votre navigateur à jour, activez l’accélération graphique dans ses réglages, ou essayez un autre appareil.'],
  telechargement: ['Le jeu n’a pas pu être téléchargé', 'Vérifiez votre connexion, puis réessayez.'],
  demarrage: ['Le jeu n’a pas pu démarrer', 'Fermez les autres onglets et applications qui utilisent beaucoup de mémoire, puis réessayez.'],
  interrompu: ['L’affichage s’est interrompu', 'La carte graphique a cessé de répondre. Relancez le jeu : vos records et vos réglages sont conservés.'],
} as const;

/** Le navigateur ne sait pas lire le code du jeu. */
export const ancien = () => (window as unknown as { ancien: () => void }).ancien();

export function echouer(p: keyof typeof PROBLEMES) {
  for (const d of document.querySelectorAll('dialog[open]')) (d as HTMLDialogElement).close();
  const [titre, texte] = PROBLEMES[p];
  (window as unknown as { signaler: (titre: string, texte: string) => void }).signaler(titre, texte);
}

/** La barre glisse vers `part` ; l'animation continue même pendant que la page construit le décor. */
export function avancement(part: number, texte: string, duree = 1) {
  const b = el('chargement-barre').style;
  b.transitionDuration = `${duree}s`;
  b.transform = `scaleX(${part})`;
  el('chargement-etat').textContent = texte;
}

/** Un message d'échec déjà affiché reste à l'écran. */
export function terminer() { const c = el('chargement'); if (__ESSAI__ && location.search.includes('manuel')) c.style.transition = 'none'; if (!c.classList.contains('erreur')) c.classList.add('fini'); }
/** Laisse le navigateur afficher ce qui vient de changer. */
export const respirer = () => new Promise<void>((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 200); });
