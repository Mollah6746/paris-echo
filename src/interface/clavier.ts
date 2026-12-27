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
  onSon = () => {};
  /** Raccourcis à une lettre (g, p, h…) ; rend vrai si la touche a servi. */
  onLettre = (_l: string): boolean => false;
  /** Toute autre touche, ou une touche de conduite (`conduite`). */
  onTouche = (_conduite: boolean, _sens = 0) => {};

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Une fenêtre ouverte garde le clavier pour elle : Échap la ferme, et l'on peut y écrire
      if (document.querySelector('dialog[open]')) return;
      // Dans un menu, les flèches et Espace servent aux curseurs et aux boutons.
      const menu = e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement;
      if (e.code in TOUCHES && !menu) { this.enfoncees.add(e.code); e.preventDefault(); const t = TOUCHES[e.code]; if (!e.repeat) this.onTouche(true, t === 'droite' ? 1 : t === 'gauche' ? -1 : 0); }
      else if (e.repeat) return;
      else if (e.code === 'Escape') this.onPause();
      else if (e.key.toLowerCase() === 'm') this.onSon();
      else if (e.key.length === 1 && this.onLettre(e.key.toLowerCase())) return;
      else if (menu) return;
      else { if (e.code === 'KeyR') this.onReplacer(); else if (e.code === 'Enter') e.preventDefault(); this.onTouche(false); }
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
