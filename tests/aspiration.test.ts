import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { piloter } from '../src/conduite/pilote';
import { Vehicule } from '../src/conduite/vehicule';
import { Course } from '../src/course/course';
import { Records } from '../src/course/records';
import { CIRCUITS, PERIPHERIQUE, Piste } from '../src/monde/piste';

const pas = CONFIG.simulation.pas, p = new Piste(PERIPHERIQUE);

/** Un tour lancé, seul ou derrière un écho, avec cette nitro au départ. `deboiter` : distance où l’on change de file. `nitroEcho` : l’écho a lui-même brûlé la sienne. Rend son temps. */
function tour(suivre: boolean, nitro: number, nitroEcho = 0, deboiter = 27) {
  const v = new Vehicule(p), c = new Course(p, new Records('test', false));
  c.commencer(v);
  while (c.phase === 'elan') { v.avancer(pas, { ...piloter(v, p), nitro: false }); c.avancer(pas, v); }
  // Le premier tour devient l'écho
  v.nitro = nitroEcho;
  while (c.tours.length < 1) { const k = piloter(v, p); if (!nitroEcho) k.nitro = false; v.avancer(pas, k); c.avancer(pas, v); }
  if (!suivre) c.echos.length = 0;
  v.nitro = nitro;
  let double = 0, cote = 0;
  while (c.tours.length < 2) {
    const e = c.echos[0], proche = e && e.distance > -4 && e.distance < deboiter;
    // Il choisit son côté une fois pour toutes, comme un joueur
    if (proche && !cote) cote = e.pose.ecart > 0 ? -1 : 1;
    const ecart = !e || e.distance < -4 ? 0 : proche ? e.pose.ecart + cote * 3.9 : e.pose.ecart;
    // La nitro gagnée dans le sillage sert à doubler
    const cmd = piloter(v, p, Math.max(-7, Math.min(7, ecart)));
    if (!suivre && !nitro) cmd.nitro = false;
    v.avancer(pas, cmd);
    c.avancer(pas, v);
    if (e && !double && e.distance < -5) double = c.temps;
  }
  return { temps: c.tours[1], double, chocs: c.chocs };
}

describe('aspiration sur le Périphérique', () => {
  it('suivre puis doubler gagne au moins 1,5 s sur la nitro seule', () => {
    const seul = tour(false, 0), nitro = tour(false, 1), sillage = tour(true, 0), rapide = [27, 45, 60].map((d) => tour(true, 1, 1, d)).sort((a, b) => a.temps - b.temps)[0];
    console.log(`seul ${seul.temps.toFixed(2)} s ; nitro pleine ${nitro.temps.toFixed(2)} s ; aspiration ${sillage.temps.toFixed(2)} s, écho doublé à ${sillage.double.toFixed(1)} s, chocs ${sillage.chocs} ; derrière un écho rapide, même nitro ${rapide.temps.toFixed(2)} s, chocs ${rapide.chocs}`);
    expect(sillage.double).toBeGreaterThan(0);
    expect(nitro.temps - sillage.temps).toBeGreaterThan(1.5);
    expect(nitro.temps - rapide.temps).toBeGreaterThan(1.5);
  });
  it('ne change pas les autres circuits', () => {
    for (const d of CIRCUITS) if (!d.rapide) expect(new Piste(d).aspiration).toMatchObject({ vitesse: .13, acceleration: 11, nitro: 0, elan: 0 });
  });
  it('garde une vitesse maximale lisible', () => {
    expect((1 + p.aspiration.vitesse) * CONFIG.conduite.vitesseMaxNitro).toBeLessThan(112);
  });
});
