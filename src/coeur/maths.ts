export const borner = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
export const melanger = (a: number, b: number, t: number) => a + (b - a) * t;
export const lisser = (a: number, b: number, v: number) => {
  const t = borner((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Rapproche a de b, indépendamment de la durée de l'image. */
export const amortir = (a: number, b: number, taux: number, dt: number) => a + (b - a) * (1 - Math.exp(-taux * dt));
/** Ramène un angle dans ]-PI, PI]. */
export const angle = (a: number) => {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
};
/** Rapproche v de cible d'au plus pas. */
export const avancerVers = (v: number, cible: number, pas: number) =>
  Math.abs(cible - v) <= pas ? cible : v + Math.sign(cible - v) * pas;
/** Générateur pseudo-aléatoire à graine : décors identiques à chaque partie. */
export const hasard = (graine: number) => () => {
  graine = (graine + 0x6d2b79f5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
