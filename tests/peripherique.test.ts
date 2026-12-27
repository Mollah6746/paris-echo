import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Circulation } from '../src/monde/peripherique';
import { MONTMARTRE, PERIPHERIQUE, PISTE_ESSAI, Piste } from '../src/monde/piste';

const p = new Piste(PERIPHERIQUE);
describe('Périphérique', () => {
  it('garde toute la circulation hors de ma route, même dans les virages serrés', () => {
    const t = new Circulation(p);
    let mini = Infinity;
    for (let s = 0; s < 120; s++) {
      t.animer(.7);
      for (const a of t.autos) { const q = p.point(a.d, a.e); for (let i = 0; i < p.n; i += 2) mini = Math.min(mini, Math.hypot(q.x - p.x[i], q.z - p.z[i])); }
    }
    console.log(`${t.autos.length} voitures d'en face, au plus près à ${(mini - p.demiLargeur - CONFIG.conduite.demiLargeur).toFixed(1)} m du bord de ma route`);
    expect(mini).toBeGreaterThan(p.demiLargeur + 2.5);
  });
  it('sait quand on est en tunnel', () => {
    for (const [a, b] of PERIPHERIQUE.rapide!.tunnels) { expect(p.tunnel((a + b) / 2)).toBe(1); expect(p.tunnel(a - 20)).toBe(0); expect(p.tunnel(b + 20)).toBe(0); }
    expect(new Piste(MONTMARTRE).tunnel(100)).toBe(0);
  });
  it('ne change pas l’aspiration des deux autres circuits', () => {
    for (const d of [PISTE_ESSAI, MONTMARTRE]) expect(new Piste(d).aspiration).toBe(CONFIG.echos.aspiration);
  });
});
