import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { PiloteDemo } from '../src/conduite/pilote';
import { Vehicule } from '../src/conduite/vehicule';
import { Course } from '../src/course/course';
import { Records } from '../src/course/records';
import { CIRCUITS, Piste } from '../src/monde/piste';

describe.each(CIRCUITS.map((d) => [d.nom, d] as const))('%s', (_, d) => {
  const t0 = performance.now(), p = new Piste(d), charge = performance.now() - t0;
  it('laisse de la place partout pour doubler quatre échos', () => {
    // Quatre voitures de 2 m côte à côte, plus la mienne et de l'air
    expect(p.demiLargeur * 2).toBeGreaterThanOrEqual(17);
    const rayon = 1 / Math.max(...p.courbure.map(Math.abs));
    let voisin = Infinity;
    for (let i = 0; i < p.n; i += 4) for (let j = 0; j < p.n; j += 4) {
      const e = Math.min(Math.abs(i - j), p.n - Math.abs(i - j)) * p.pas;
      if (e > 110) voisin = Math.min(voisin, Math.hypot(p.x[i] - p.x[j], p.z[i] - p.z[j]));
    }
    const pentes = [...p.pente];
    console.log(`${d.nom} : ${p.longueur.toFixed(0)} m, rayon mini ${rayon.toFixed(0)} m, rues à ${voisin.toFixed(0)} m, pente ${(100 * Math.min(...pentes)).toFixed(0)} à +${(100 * Math.max(...pentes)).toFixed(0)} %, préparé en ${charge.toFixed(0)} ms`);
    expect(rayon).toBeGreaterThan(p.demiLargeur + 8);
    expect(voisin).toBeGreaterThan(48);
    expect(Math.max(...pentes.map(Math.abs))).toBeLessThan(.2);
  });
  it('se boucle cinq fois sans se bloquer', () => {
    const v = new Vehicule(p), c = new Course(p, new Records('test', false)), demo = new PiloteDemo(p, c);
    c.commencer(v);
    let murs = 0, drift = 0, n = 0;
    for (; n < 120 * 400 && c.phase !== 'fin'; n++) { v.avancer(CONFIG.simulation.pas, demo.piloter(v)); c.avancer(CONFIG.simulation.pas, v); if (v.choc > 3) murs++; if (v.drift) drift++; }
    console.log(`${d.nom} : tours ${c.tours.map((t) => t.toFixed(1)).join(' ')} s, drift ${(100 * drift / n).toFixed(0)} %, chocs aux murs ${murs}, frôlements ${c.frolements}, chocs ${c.chocs}`);
    expect(c.tours).toHaveLength(5);
  });
});
