/** Petit écran tactile (téléphone), quelle que soit son orientation. */
export const telephone = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 600;

/** Téléphone tenu debout : le jeu attend qu'on le tourne. */
export const debout = () => telephone() && innerHeight > innerWidth;

export const iPhone = () => /iPhone|iPod/.test(navigator.userAgent);

/** Ouvert depuis l'écran d'accueil, donc sans les barres du navigateur. */
export const installe = () => (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
