import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { PiloteDemo } from '../src/conduite/pilote';
import { Vehicule } from '../src/conduite/vehicule';
import { Course } from '../src/course/course';
import { chronometre, cleJour, defiDuJour, Defis, rang, valeur, type Genre } from '../src/course/defi';
import { Historique, total } from '../src/course/historique';
import { depuisAncre, nettoyer, versAncre } from '../src/course/partage';
import { Records } from '../src/course/records';
import { Releve, somme } from '../src/course/releve';
import { CIRCUITS, Piste } from '../src/monde/piste';
import { Choix } from '../src/voiture/choix';

const pas = CONFIG.simulation.pas, jour = (n: number) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

describe('défi du jour', () => {
  const an = Array.from({ length: 360 }, (_, i) => defiDuJour(jour(i)));
  it('est le même pour tous, un jour donné', () => { expect(defiDuJour('2027-03-04')).toEqual(defiDuJour('2027-03-04')); });
  it('change chaque jour de circuit, de voiture et d’objectif', () => {
    for (let i = 1; i < an.length; i++) for (const k of ['circuit', 'voiture', 'genre'] as const) expect(an[i][k]).not.toBe(an[i - 1][k]);
  });
  it('fait revenir chaque circuit, voiture et objectif aussi souvent', () => {
    for (const k of ['circuit', 'voiture', 'genre'] as const) { const n = new Map<unknown, number>(); for (const d of an) n.set(d[k], (n.get(d[k]) ?? 0) + 1); expect(Math.max(...n.values()) - Math.min(...n.values())).toBeLessThan(3); }
  });
  it('a trois paliers de plus en plus durs', () => {
    for (const d of an) { expect(d.paliers).toHaveLength(3); const s = chronometre(d.genre) ? -1 : 1; expect((d.paliers[1] - d.paliers[0]) * s).toBeGreaterThan(0); expect((d.paliers[2] - d.paliers[1]) * s).toBeGreaterThan(0); }
  });
  it('relève les paliers des frôlements à partir du 28 décembre 2026, sans toucher aux jours d’avant', () => {
    expect(defiDuJour('2026-12-27')).toMatchObject({ genre: 'frolements', paliers: [3, 6, 10], voiture: 'sillage', circuit: { cle: 'montmartre' } });
    for (let n = 0; n < 60; n++) { const j = new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10), d = defiDuJour(j); if (d.genre === 'frolements') expect(d.paliers[0] > 3).toBe(j >= '2026-12-28'); }
    const f = an.filter((d) => d.genre === 'frolements');
    expect(new Set(f.map((d) => d.circuit.cle)).size).toBe(4);
    for (const d of f) expect(d.paliers.every((p, i) => p > [3, 6, 10][i])).toBe(true);
  });
  it('donne les médailles aux bons seuils', () => {
    const t = { ...an[0], genre: 'temps' as Genre, paliers: [165, 150, 140] }, f = { ...an[0], genre: 'frolements' as Genre, paliers: [3, 6, 10] };
    expect([null, 166, 165, 150, 139].map((v) => rang(t, v))).toEqual([0, 0, 1, 2, 3]);
    expect([0, 2, 3, 9, 10].map((v) => rang(f, v))).toEqual([0, 0, 1, 2, 3]);
  });
  it('garde le meilleur résultat et compte les jours d’affilée', () => {
    const d = new Defis(false), f = (j: string) => ({ ...an[0], jour: j, genre: 'frolements' as Genre, paliers: [3, 6, 10] });
    expect(d.proposer(f('2027-05-01'), 7)).toBe(true);
    expect(d.proposer(f('2027-05-01'), 4)).toBe(false);
    expect(d.lire('2027-05-01')).toEqual({ valeur: 7, rang: 2 });
    d.proposer(f('2027-04-30'), 3); d.proposer(f('2027-04-28'), 3);
    expect(d.suite('2027-05-01')).toBe(2);
    expect(d.suite('2027-05-02')).toBe(2);
    expect(d.suite('2027-05-03')).toBe(0);
  });
  it('ne change pas les défis d’avant l’arrivée de la tour, puis la propose', () => {
    expect(['2026-12-27', '2026-12-28'].map((j) => defiDuJour(j).circuit.cle)).toEqual(['montmartre', 'quais'].map((c) => CIRCUITS.find((d) => d.cle === c || c === 'quais' && d === CIRCUITS[0])!.cle));
    for (let j = 1; j <= 28; j++) expect(defiDuJour(`2026-12-${String(j).padStart(2, '0')}`).circuit.tour).toBeUndefined();
    expect(an.some((d) => d.circuit.tour)).toBe(true);
  });
  it('suit l’heure locale', () => { expect(cleJour(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05'); });
  it('impose une voiture sans toucher au choix du garage', () => {
    const c = new Choix(false); c.prendre('pave'); c.imposee = 'sillage';
    expect(c.voiture).toBe('sillage'); c.imposee = null; expect(c.voiture).toBe('pave');
  });
});

describe('lien de partage', () => {
  const p = { circuit: CIRCUITS[0], voiture: 'pave' as const, tours: [28.766, 28.435, 28.781, 28.163, 27.797], nom: 'Zoé & Cie. #1' };
  it('rend exactement le temps envoyé, sur chaque circuit', () => { for (const circuit of CIRCUITS) expect(depuisAncre(versAncre({ ...p, circuit }))).toEqual({ ...p, circuit }); });
  it('lit toujours les liens envoyés avant le quatrième circuit', () => {
    for (const [nom, i] of [['quais', 0], ['montmartre', 1], ['peripherique', 2]] as const) expect(depuisAncre(`#temps=${nom}.pave.m72-lxv-m7h-lqb-lg5.Zo%C3%A9`)).toMatchObject({ circuit: CIRCUITS[i], voiture: 'pave', nom: 'Zoé' });
  });
  it('ignore une adresse sans temps et refuse un lien abîmé ou absurde', () => {
    expect(depuisAncre('')).toBeNull(); expect(depuisAncre('#autre')).toBeNull();
    for (const a of ['#temps=', '#temps=quais', '#temps=lune.pave.a-b-c-d-e', '#temps=quais.constructor.m72-m72-m72-m72-m72.', '#temps=quais.pave.m72-m72-m72.', '#temps=quais.pave.1-1-1-1-1.', '#temps=quais.pave.m72-m72-m72-m72-<b>.']) expect(depuisAncre(a)).toBe('illisible');
  });
  it('nettoie le nom', () => { expect(nettoyer('  A\u202Eb\n\u0000c  ')).toBe('Abc'); expect([...nettoyer('é'.repeat(50))]).toHaveLength(CONFIG.partage.nomMax); expect((depuisAncre('#temps=quais.pave.m72-m72-m72-m72-m72.%E0%A4%A') as { nom: string }).nom).toBe(''); });
});

describe('statistiques', () => {
  const d = CIRCUITS[1], p = new Piste(d), v = new Vehicule(p), c = new Course(p, new Records('t', false)), demo = new PiloteDemo(p, c), r = new Releve();
  c.commencer(v);
  let drift = 0, vmax = 0;
  for (let i = 0; i < 120 * 300 && c.phase !== 'fin'; i++) { v.avancer(pas, demo.piloter(v)); const avant = c.phase; c.avancer(pas, v); r.avancer(pas, v, c); if (avant === 'course' && c.phase === 'course') { if (v.drift) drift += pas; vmax = Math.max(vmax, v.vitesse * 3.6); } }
  r.avancer(pas, v, c);
  const f = r.conclure(c, d.cle, 'nocturne', p.longueur, '2027-01-02', new Date(2027, 0, 2, 9, 5).getTime());
  it('mesurent les cinq tours sans rien perdre', () => {
    expect(f.tours).toHaveLength(5);
    expect(total(f)).toBeCloseTo(c.total, 2);
    expect(somme(f.tours, (t) => t.frolements)).toBe(c.frolements);
    expect(somme(f.tours, (t) => t.chocs)).toBe(c.chocs);
    expect(Math.abs(r.drift - drift)).toBeLessThan(.1);
    expect(r.vmax).toBeCloseTo(vmax, 0);
    expect(f.tours.every((t) => t.drifts > 0 && t.long <= t.drift + 5)).toBe(true);
    expect(f.distance).toBeGreaterThan(7000);
  });
  it('alimentent le défi', () => {
    const e = { ...defiDuJour('2027-01-02'), genre: 'drift' as Genre };
    expect(valeur(e, c, r)).toBe(r.drift);
    expect(valeur({ ...e, genre: 'temps' }, c, r)).toBe(c.total);
    expect(valeur({ ...e, genre: 'tour' }, c, r)).toBe(Math.min(...c.tours));
  });
  it('s’exportent dans un format lu par un tableur français', () => {
    const h = new Historique(false); h.courses = [f];
    const l = h.csv().split('\r\n'), n = l[0].split(';').length;
    expect(l[0].startsWith('\uFEFFDate;')).toBe(true);
    expect(l).toHaveLength(7);
    for (const x of l.slice(0, 6)) expect(x.split(';')).toHaveLength(n);
    expect(l[1]).toMatch(/^02\/01\/2027;09:05;Montmartre;Nocturne;oui;1;\d+,\d{3};\d+;\d+,\d{2};/);
    expect(h.bilan.courses).toBe(1);
  });
  it('restent vides sans erreur', () => { const h = new Historique(false); expect(h.bilan.vmax).toBe(0); expect(h.bilan.temps).toBe(0); });
});
