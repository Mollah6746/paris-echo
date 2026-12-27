const CLE = 'paris-echo:calme';
const systeme = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let garde: string | null = null;
try { garde = localStorage.getItem(CLE); } catch { /* stockage refusé */ }

/** Option « réduire les flashs, tremblements et flou ». Au départ, elle suit le réglage du système. */
export const CONFORT = { calme: garde === null ? systeme : garde === 'oui' };

const montrer = () => { if (typeof document !== 'undefined') document.body.classList.toggle('calme', CONFORT.calme); };
export function calmer(oui: boolean) {
  CONFORT.calme = oui;
  montrer();
  try { localStorage.setItem(CLE, oui ? 'oui' : 'non'); } catch { /* stockage refusé */ }
}
montrer();

/** Courte vibration du téléphone, quand on joue au doigt. */
export function vibrer(ms: number) {
  if (!CONFORT.calme && document.body.classList.contains('tactile')) navigator.vibrate?.(ms);
}
