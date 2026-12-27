import { describe, expect, it } from 'vitest';
import { CONFIG, type CleVoiture } from '../src/config';
import { piloter } from '../src/conduite/pilote';
import { COMMANDES_NEUTRES, Vehicule } from '../src/conduite/vehicule';
import { Course } from '../src/course/course';
import { Records } from '../src/course/records';
import { CIRCUITS, Piste } from '../src/monde/piste';
import { CLES, Choix } from '../src/voiture/choix';
import { modele } from '../src/voiture/modeles';

const pas = CONFIG.simulation.pas;
/** Trois tours lancés, sans écho : rend le meilleur. */
function chrono(p: Piste, c: CleVoiture) {
  const v = new Vehicule(p, CONFIG.voitures[c].profil), k = new Course(p, new Records('test', false));
  k.commencer(v);
  for (let i = 0; i < 120 * 300 && k.tours.length < 3; i++) { v.avancer(pas, piloter(v, p)); k.avancer(pas, v); k.echos.length = 0; }
  return Math.min(...k.tours);
}

describe('trois voitures', () => {
  const temps = CIRCUITS.map((d) => { const p = new Piste(d); return { nom: d.nom, t: Object.fromEntries(CLES.map((c) => [c, chrono(p, c)])) as Record<CleVoiture, number> }; });
  for (const { nom, t } of temps) console.log(nom, CLES.map((c) => `${c} ${t[c].toFixed(2)} s`).join(', '));
  it('restent proches : aucune n’est imbattable partout', () => {
    for (const { t } of temps) { const l = Object.values(t); expect(Math.max(...l) / Math.min(...l)).toBeLessThan(1.03); }
    const gagnantes = new Set(temps.map(({ t }) => CLES.reduce((a, b) => (t[a] < t[b] ? a : b))));
    expect(gagnantes.size).toBeGreaterThan(1);
  });
  it('ont chacune leur terrain : Sillage au Périphérique, Pavé à Montmartre', () => {
    const [, m, p] = temps;
    expect(p.t.sillage).toBeLessThan(p.t.nocturne);
    expect(p.t.sillage).toBeLessThan(p.t.pave);
    expect(m.t.pave).toBeLessThan(m.t.nocturne);
    expect(m.t.pave).toBeLessThan(m.t.sillage);
  });
  it('Pavé part mieux, Sillage va plus vite', () => {
    const p = new Piste({ cle: 'e', nom: '', resume: '', sol: 'bitume', largeur: 3000, points: Array.from({ length: 12 }, (_, i) => [4000 * Math.cos(-i * Math.PI / 6), 4000 * Math.sin(-i * Math.PI / 6)] as const) });
    const apres = (c: CleVoiture, s: number) => { const v = new Vehicule(p, CONFIG.voitures[c].profil); for (let i = 0; i < s * 120; i++) v.avancer(pas, { ...COMMANDES_NEUTRES, gaz: 1 }); return v.vitesse; };
    expect(apres('pave', 1.5)).toBeGreaterThan(apres('sillage', 1.5));
    expect(apres('sillage', 20)).toBeGreaterThan(apres('pave', 20));
  });
});

describe('carrosseries', () => {
  it.each(CLES)('%s : pièces valides, dans le gabarit de collision', (c) => {
    const m = modele(c), pieces = [...m.carbone(), ...m.peint(), ...m.neons(), ...m.corpsEcho(), ...Object.values(m.lumieres()).flat(), ...Object.values(m.lumieresEcho()).flat(), m.forme.maillerPoupe(0, 1, 9), m.forme.fermer(m.forme.nez, .1)];
    for (const g of pieces) {
      const a = g.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        expect(Number.isFinite(a[i] + a[i + 1] + a[i + 2])).toBe(true);
        if (Math.abs(a[i]) > 1.12 || a[i + 1] < .05 || Math.abs(a[i + 2]) > 2.95) throw new Error(`${c} dépasse : ${[...a.slice(i, i + 3)]}`);
      }
    }
  });
});

describe('choix du garage', () => {
  it('ignore les valeurs inconnues', () => {
    const c = new Choix(false, new URLSearchParams('voiture=sillage&peinture=rien&neon=citron'));
    expect(c.voiture).toBe('sillage');
    expect(c.tenue).toEqual({ peinture: 'nuit', finition: 'nacre', neon: 'citron' });
    c.prendre('toString');
    expect(c.voiture).toBe('sillage');
  });
});
