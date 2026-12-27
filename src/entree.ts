import { ancien, avancement, echouer, respirer, terminer } from './interface/chargement';

(window as unknown as { lu: boolean }).lu = true;

/** WebGL 2, et de quoi dessiner des lumières plus vives que le blanc. */
function capable() {
  try {
    const g = document.createElement('canvas').getContext('webgl2');
    if (!g) return false;
    const ok = !!(g.getExtension('EXT_color_buffer_float') ?? g.getExtension('EXT_color_buffer_half_float')) && g.getParameter(g.MAX_TEXTURE_SIZE) >= 4096;
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch { return false; }
}

async function lancer() {
  if (!capable()) { echouer('affichage'); return; }
  avancement(.35, 'Les rues s’allument', 1.5);
  let jeu: typeof import('./main');
  try { jeu = await import('./main'); } catch (e) { console.error(e); if (e instanceof SyntaxError) ancien(); else echouer('telechargement'); return; }
  avancement(.92, 'La pluie s’arrête', 5);
  await respirer();
  try { jeu.demarrer(); } catch (e) { console.error(e); echouer('demarrage'); return; }
  avancement(1, 'La piste est à vous', .3);
  await respirer();
  terminer();
}
void lancer();
