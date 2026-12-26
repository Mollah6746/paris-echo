import { CONFIG } from '../config';
import type { Vehicule } from '../conduite/vehicule';

const el = (id: string) => document.getElementById(id)!;

export class Tableau {
  private readonly vitesse = el('vitesse');
  private readonly nitro = el('nitro-niveau');
  private readonly drift = el('drift');
  private readonly driftValeur = el('drift-valeur');
  private derniereDuree = 0;
  private maintien = 0;

  mettreAJour(v: Vehicule, dt: number) {
    this.vitesse.textContent = String(Math.round(Math.abs(v.vitesse) * 3.6));
    this.nitro.style.transform = `scaleX(${v.nitro.toFixed(3)})`;
    this.nitro.parentElement!.classList.toggle('active', v.nitroActive);
    if (v.drift) { this.derniereDuree = v.tempsDrift; this.maintien = 0.9; } else this.maintien -= dt;
    this.drift.classList.toggle('visible', this.maintien > 0 && this.derniereDuree > 0.35);
    const degres = Math.round((Math.abs(v.glisse) * 180) / Math.PI);
    this.driftValeur.textContent = `${this.derniereDuree.toFixed(1).replace('.', ',')} s${v.drift ? ` · ${degres}°` : ''}`;
    document.documentElement.style.setProperty('--neon', `#${CONFIG.voiture.neon.toString(16).padStart(6, '0')}`);
  }
}
