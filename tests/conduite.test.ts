import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { piloter } from '../src/conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule, type Commandes } from '../src/conduite/vehicule';
import { Piste, PISTE_ESSAI } from '../src/monde/piste';

const dt = CONFIG.simulation.pas;
const piste = new Piste(PISTE_ESSAI);
/** Immense anneau : de la place pour mesurer sans toucher de mur. */
const plaine = new Piste({
  cle: 'essai', resume: '', sol: 'bitume',
  nom: 'plaine', largeur: 3000,
  points: Array.from({ length: 12 }, (_, i) => [4000 * Math.cos(-i * Math.PI / 6), 4000 * Math.sin(-i * Math.PI / 6)] as const),
});
const rouler = (v: Vehicule, s: number, cmd: Partial<Commandes>, suivi?: () => void) => {
  for (let i = 0; i < s / dt; i++) { v.avancer(dt, { ...COMMANDES_NEUTRES, ...cmd }); suivi?.(); }
};
const lance = (vitesse: number) => {
  const v = new Vehicule(plaine);
  v.vitesse = vitesse;
  return v;
};

describe('piste', () => {
  it('forme une boucle roulable, sans virage impossible', () => {
    const kMax = Math.max(...Array.from(piste.courbure, Math.abs));
    console.log('longueur', piste.longueur.toFixed(0), 'rayon min', (1 / kMax).toFixed(1));
    expect(1 / kMax).toBeGreaterThan(24);
    expect(piste.longueur).toBeGreaterThan(900);
  });
  it('mesure un écart positif à gauche', () => {
    const p = piste.point(300, 3);
    expect(piste.reperer(p.x, p.z).ecart).toBeCloseTo(3, 1);
  });
});

describe('conduite', () => {
  it('accélère vite et plafonne', () => {
    const v = lance(0);
    let t = 0, t100 = 0;
    rouler(v, 14, { gaz: 1 }, () => { t += dt; if (!t100 && v.vitesse > 27.8) t100 = t; });
    console.log('0-100 km/h', t100.toFixed(2), 's ; max', (v.vitesse * 3.6).toFixed(0), 'km/h');
    expect(t100).toBeLessThan(2.2);
    expect(v.vitesse).toBeLessThanOrEqual(CONFIG.conduite.vitesseMax);
    expect(v.vitesse).toBeGreaterThan(CONFIG.conduite.vitesseMax * 0.93);
  });

  it('entre en drift vite, dépasse peu et tient un angle stable', () => {
    for (const vitesse of [15, 30, 45, 65]) for (const sens of [1, -1]) {
      const v = lance(vitesse);
      let max = 0, entree = 0, t = 0;
      rouler(v, 2.5, { gaz: 1, drift: true, direction: sens }, () => {
        t += dt; max = Math.max(max, Math.abs(v.glisse));
        if (!entree && Math.abs(v.glisse) > CONFIG.conduite.drift.angleNeutre) entree = t;
      });
      expect(entree).toBeLessThan(0.4);
      expect(max).toBeLessThan(CONFIG.conduite.drift.angleBraque * 1.15);
      expect(v.glisse * sens).toBeCloseTo(CONFIG.conduite.drift.angleBraque, 1);
      expect(v.vitesse).toBeGreaterThan(Math.min(vitesse, 40) * 0.95);
    }
  });

  it('tourne plus serré en drift, et le contre-braquage ouvre la trajectoire', () => {
    const rotation = (cmd: Partial<Commandes>) => {
      const v = lance(42);
      rouler(v, 0.6, { gaz: 1, direction: 1, drift: cmd.drift });
      const a = v.trajectoire;
      rouler(v, 0.4, { gaz: 1, ...cmd });
      return Math.atan2(Math.sin(v.trajectoire - a), Math.cos(v.trajectoire - a)) / 0.4;
    };
    const adherence = rotation({ direction: 1 }), plein = rotation({ direction: 1, drift: true });
    const neutre = rotation({ direction: 0, drift: true }), contre = rotation({ direction: -1, drift: true });
    console.log('rotation rad/s', { adherence, plein, neutre, contre });
    expect(plein).toBeGreaterThan(adherence * 1.4);
    expect(plein).toBeGreaterThan(neutre);
    expect(neutre).toBeGreaterThan(contre);
  });

  it('se redresse après le drift et relance', () => {
    const v = lance(40);
    rouler(v, 1.5, { gaz: 1, drift: true, direction: 1 });
    const avant = v.vitesse;
    expect(v.nitro).toBeGreaterThan(CONFIG.conduite.nitro.depart);
    rouler(v, 0.7, { gaz: 1 });
    expect(Math.abs(v.glisse)).toBeLessThan(0.05);
    expect(v.vitesse).toBeGreaterThan(avant);
  });

  it('ne reste jamais bloqué contre un mur', () => {
    for (const sens of [1, -1]) {
      const v = new Vehicule(piste);
      rouler(v, 20, { gaz: 1, direction: sens }, () => {
        expect(Number.isFinite(v.x + v.z + v.vitesse + v.glisse)).toBe(true);
        expect(Math.abs(v.repere.ecart)).toBeLessThan(piste.demiLargeur);
      });
      rouler(v, 2, { frein: 1 });
      rouler(v, 4, { gaz: 1 });
      expect(v.vitesse).toBeGreaterThan(8);
    }
  });

  it('garde un angle maîtrisé même en driftant dans un mur', () => {
    for (const sens of [1, -1]) for (const vitesse of [20, 45, 70]) {
      const v = new Vehicule(piste);
      v.vitesse = vitesse;
      let max = 0, exces = 0;
      rouler(v, 3, { gaz: 1, drift: true, direction: sens }, () => {
        max = Math.max(max, Math.abs(v.glisse));
        if (Math.abs(v.glisse) > CONFIG.conduite.drift.angleBraque * 1.15) exces += dt;
      });
      expect(max * 180 / Math.PI).toBeLessThan(55);
      expect(exces).toBeLessThan(0.25);
    }
  });

  it('est déterministe', () => {
    const faire = () => {
      const v = new Vehicule(piste);
      for (let i = 0; i < 4000; i++) v.avancer(dt, piloter(v, piste));
      return [v.x, v.z, v.trajectoire, v.vitesse];
    };
    expect(faire()).toEqual(faire());
  });

  it('boucle un tour propre en enchaînant les drifts', () => {
    const v = new Vehicule(piste);
    let t = 0, enDrift = 0, chocs = 0, derniere = 0, progres = 0, max = 0;
    while (progres < piste.longueur && t < 90) {
      v.avancer(dt, piloter(v, piste));
      let d = v.repere.distance - derniere;
      if (d < -piste.longueur / 2) d += piste.longueur;
      if (d > piste.longueur / 2) d -= piste.longueur;
      progres += d; derniere = v.repere.distance; t += dt;
      if (v.drift) enDrift += dt;
      if (v.choc > 2) chocs++;
      max = Math.max(max, v.vitesse);
    }
    console.log(`tour ${t.toFixed(1)} s, drift ${enDrift.toFixed(1)} s, chocs ${chocs}, max ${(max * 3.6).toFixed(0)} km/h`);
    expect(t).toBeLessThan(60);
    expect(chocs).toBeLessThan(4);
    expect(enDrift).toBeGreaterThan(5);
  });
});
