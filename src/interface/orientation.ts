import { debout, telephone } from '../coeur/appareil';

type Verrou = ScreenOrientation & { lock?: (o: string) => Promise<void> };
const verrou = () => (screen.orientation as Verrou | undefined);

/** Plein écran et format paysage, quand le navigateur le permet. À appeler pendant un appui. */
export function pleinEcran() {
  if (!telephone()) return;
  const verrouiller = () => verrou()?.lock?.('landscape').catch(() => { /* refusé : on tourne le téléphone à la main */ });
  if (document.fullscreenElement) { void verrouiller(); return; }
  void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(verrouiller).catch(() => { /* refusé : on joue dans la page */ });
}

/** Téléphone debout : un écran demande de le tourner. `changer` reçoit vrai quand il s'affiche, faux quand on est en paysage. */
export function surveillerOrientation(changer: (debout: boolean) => void) {
  const fenetre = document.getElementById('tourner') as HTMLDialogElement, bouton = document.getElementById('tourner-paysage')!;
  bouton.hidden = !document.documentElement.requestFullscreen || !verrou()?.lock;
  bouton.addEventListener('click', pleinEcran);
  let affiche = false;
  const verifier = () => {
    const d = debout();
    if (d === affiche) return;
    affiche = d;
    if (d) fenetre.showModal(); else fenetre.close();
    changer(d);
  };
  fenetre.addEventListener('cancel', (e) => e.preventDefault());
  // Le geste « retour » d'Android ferme quand même la fenêtre : on la rouvre
  fenetre.addEventListener('close', () => { if (affiche && !fenetre.open) fenetre.showModal(); });
  addEventListener('resize', verifier);
  // L'iPhone annonce parfois ses nouvelles dimensions après coup
  addEventListener('orientationchange', () => { if (telephone()) setTimeout(() => dispatchEvent(new Event('resize')), 350); });
  verifier();
}

/** Pendant la course au doigt, un « retour » accidentel met en pause au lieu de quitter la page. */
export function garderPage(enCourse: () => boolean, retenir: () => void) {
  let adresse = '';
  addEventListener('popstate', () => {
    if (!adresse || location.href !== adresse) return;
    if (enCourse()) { history.pushState(null, ''); retenir(); } else { adresse = ''; history.back(); }
  });
  return () => { if (adresse !== location.href && telephone()) { adresse = location.href; history.pushState(null, ''); } };
}

/** Fiche de l'application, pour l'écran d'accueil du téléphone. */
export function declarerApplication() {
  if (!telephone()) return;
  const l = document.createElement('link');
  l.rel = 'manifest';
  l.href = './manifeste.webmanifest';
  document.head.append(l);
}

/** L'écran reste allumé pendant la course, même si l'on conduit sans toucher l'écran. */
export function veiller() {
  void (navigator as { wakeLock?: { request: (t: 'screen') => Promise<unknown> } }).wakeLock?.request('screen').catch(() => { /* refusé : économie d'énergie */ });
}
