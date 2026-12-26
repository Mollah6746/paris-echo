import type { Commandes } from '../conduite/vehicule';

/**
 * On lit la position physique des touches : KeyW/KeyA/KeyS/KeyD correspondent à
 * ZQSD sur un clavier français et à WASD sur un clavier anglais.
 */
const TOUCHES: Record<string, keyof Etat> = {
  ArrowUp: 'haut', KeyW: 'haut', ArrowDown: 'bas', KeyS: 'bas', ArrowLeft: 'gauche', KeyA: 'gauche', ArrowRight: 'droite', KeyD: 'droite',
  Space: 'drift', ShiftLeft: 'nitro', ShiftRight: 'nitro',
};
interface Etat { haut: boolean; bas: boolean; gauche: boolean; droite: boolean; drift: boolean; nitro: boolean }

export class Clavier {
  private readonly enfoncees = new Set<string>();
  onPause = () => {};
  onReplacer = () => {};

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code in TOUCHES) { this.enfoncees.add(e.code); e.preventDefault(); }
      else if (e.repeat) return;
      else if (e.code === 'Escape') this.onPause();
      else if (e.code === 'KeyR') this.onReplacer();
    });
    addEventListener('keyup', (e) => this.enfoncees.delete(e.code));
    addEventListener('blur', () => this.enfoncees.clear());
  }

  private actif(nom: keyof Etat) {
    for (const c of this.enfoncees) if (TOUCHES[c] === nom) return true;
    return false;
  }

  lire(): Commandes {
    return {
      direction: (this.actif('gauche') ? 1 : 0) - (this.actif('droite') ? 1 : 0),
      gaz: this.actif('haut') ? 1 : 0, frein: this.actif('bas') ? 1 : 0,
      drift: this.actif('drift'), nitro: this.actif('nitro'),
    };
  }
}
