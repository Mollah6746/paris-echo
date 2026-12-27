import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { PiloteDemo, piloter } from '../src/conduite/pilote';
import { Vehicule } from '../src/conduite/vehicule';
import { Course, jeuEntre, type Evenement } from '../src/course/course';
import { Records } from '../src/course/records';
import { poseVide } from '../src/course/trace';
import { Piste, PISTE_ESSAI } from '../src/monde/piste';

const dt = CONFIG.simulation.pas, piste = new Piste(PISTE_ESSAI);
function preparer() {
  const v = new Vehicule(piste), c = new Course(piste, new Records('test', false));
  c.commencer(v);
  return { v, c };
}
type Partie = ReturnType<typeof preparer>;
/** Roule jusqu'à la condition ; rend les événements. */
function rouler({ v, c }: Partie, fin: () => boolean, ecart?: () => number, chaquePas?: () => void) {
  const ev: Evenement[] = [];
  const demo = new PiloteDemo(piste, c);
  for (let i = 0; i < 120 * 400 && !fin(); i++) {
    v.avancer(dt, ecart ? piloter(v, piste, ecart()) : demo.piloter(v));
    c.avancer(dt, v);
    chaquePas?.();
    ev.push(...c.evenements.splice(0));
  }
  return ev;
}
/** Partie arrêtée au tour 2, avec un écho solide placé où l'on veut autour de la voiture. */
function face(devant: number, gauche: number, vitesse: number, vitesseEcho: number) {
  const p = preparer(), { v, c } = p;
  rouler(p, () => c.tour === 2 && c.temps > 3, () => 0);
  const e = c.echos[0];
  v.placer(20, 0);
  v.vitesse = vitesse;
  let d = devant;
  (e as unknown as { avancer: (t: number) => void }).avancer = (t) => {
    e.age += t; d += vitesseEcho * t;
    const q = piste.point(20 + d, gauche);
    Object.assign(e.pose, { x: q.x, z: q.z, trajectoire: piste.reperer(q.x, q.z).cap, glisse: 0, vitesse: vitesseEcho, distance: 20 + d, ecart: gauche });
  };
  e.avancer(0);
  e.solide = true;
  c.avancer(1e-9, v);
  c.evenements.length = 0;
  return { v, c, e };
}

describe('course complète', () => {
  const p = preparer(), { c } = p;
  let maxEchos = 0, valide = true;
  const ev = rouler(p, () => c.phase === 'fin', undefined, () => { maxEchos = Math.max(maxEchos, c.echos.length); valide &&= Number.isFinite(p.v.x + p.v.vitesse); });

  it('boucle 5 tours et fait naître 4 échos', () => {
    console.log('tours', c.tours.map((t) => t.toFixed(2)).join(' '), '| frôlements', c.frolements, 'série', c.meilleureSerie, 'chocs', c.chocs);
    expect(valide).toBe(true);
    expect(c.tours).toHaveLength(5);
    expect(maxEchos).toBe(4);
    expect(ev.filter((e) => e.type === 'naissance')).toHaveLength(4);
    expect(new Set(c.echos.map((e) => e.couleur)).size).toBe(4);
  });
  it('récompense les frôlements', () => expect(c.frolements).toBeGreaterThan(0));
});

describe('échos', () => {
  it('rejoue exactement la trajectoire, le drift et la nitro', () => {
    const p = preparer(), { v, c } = p, vrai: number[][] = [];
    rouler(p, () => c.tour === 2, () => -2, () => { if (c.phase === 'course') vrai.push([v.x, v.z, v.cap, v.nitroActive ? 1 : 0, v.drift ? 1 : 0]); });
    const e = c.echos[0], q = poseVide();
    expect(vrai.some((x) => x[3]) && vrai.some((x) => x[4])).toBe(true);
    for (let i = 240; i < vrai.length - 1; i += 37) {
      e.trace.lire(i * dt, q);
      expect(Math.hypot(q.x - vrai[i][0], q.z - vrai[i][1])).toBeLessThan(.001);
      expect(Math.abs(Math.sin(q.trajectoire + q.glisse - vrai[i][2]))).toBeLessThan(.001);
      expect([q.nitro ? 1 : 0, q.drift ? 1 : 0]).toEqual(vrai[i].slice(3));
    }
  });
  it('naît sur la voiture, file devant, et ne saute jamais, même en repassant la ligne', () => {
    const p = preparer(), { v, c } = p;
    rouler(p, () => c.tour === 2, () => 3);
    const e = c.echos[0];
    expect(Math.hypot(e.pose.x - v.x, e.pose.z - v.z)).toBeLessThan(1);
    let x = e.pose.x, z = e.pose.z, saut = 0;
    for (let t = 0; t < e.duree * 2.2; t += dt) {
      e.avancer(dt);
      saut = Math.max(saut, Math.hypot(e.pose.x - x, e.pose.z - z));
      ({ x, z } = e.pose);
    }
    expect(saut).toBeLessThan(1.7);
  });
});

describe('contacts', () => {
  it('mesure le jeu entre deux carrosseries', () => {
    expect(jeuEntre(0, 0, 0, 2.96, 0, 0)).toBeCloseTo(1, 2);
    expect(jeuEntre(0, 0, 0, 0, 3, 0)).toBeLessThan(0);
    expect(jeuEntre(0, 0, 0, 0, 5.4, 0)).toBeGreaterThan(0);
  });
  it('un choc ralentit une seule fois et laisse passer', () => {
    const { v, c } = face(12, 0, 60, 30);
    let mini = 99;
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); mini = Math.min(mini, v.vitesse); }
    expect(c.chocs).toBe(1);
    expect(mini).toBeLessThan(52);
    expect(mini).toBeGreaterThan(30);
    expect(c.echos[0].devant).toBeLessThan(0);
  });
  it('un frôlement remplit la nitro et fait monter la série', () => {
    const { v, c } = face(12, 2.7, 60, 40);
    v.nitro = .2;
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect([c.frolements, c.serie, c.chocs]).toEqual([1, 1, 0]);
    expect(v.nitro).toBeCloseTo(.35, 2);
  });
  it('un contact léger de côté glisse et coûte peu', () => {
    const { v, c } = face(0, 2.2, 60, 60);
    v.trajectoire += .03; // on se rabat doucement contre lui
    const ev: Evenement[] = [];
    for (let i = 0; i < 90; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); ev.push(...c.evenements.splice(0)); }
    expect(ev.some((e) => e.type === 'glissement')).toBe(true);
    expect(c.chocs).toBe(0);
    expect(v.vitesse).toBeGreaterThan(57);
    expect(c.echos[0].jeu).toBeGreaterThan(-CONFIG.echos.tolerance - .15);
  });
  it('se dégager d’un contact léger peut donner un frôlement', () => {
    const { v, c } = face(0, 2, 60, 60);
    v.trajectoire += .03;
    for (let i = 0; i < 200; i++) { v.avancer(dt, { direction: i > 40 && i < 70 ? -.4 : 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect([c.chocs, c.frolements]).toEqual([0, 1]);
  });
  it('doubler en effleurant la carrosserie donne un frôlement, pas une collision', () => {
    const { v, c } = face(12, 2 * CONFIG.conduite.demiLargeur - .2, 60, 40);
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect([c.chocs, c.frolements]).toEqual([0, 1]);
  });
  it('foncer dans un écho coûte cher : au moins 35 km/h', () => {
    const { v, c } = face(14, .3, 72, 45), ev: Evenement[] = [];
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); ev.push(...c.evenements.splice(0)); }
    const choc = ev.find((e) => e.type === 'choc');
    expect(c.chocs).toBe(1);
    expect(choc?.type === 'choc' && choc.perte * 3.6).toBeGreaterThan(35);
  });
  it('deux échos collés ne comptent qu’un choc', () => {
    const { v, c, e } = face(12, 0, 60, 30), autre = Object.create(e) as typeof e;
    autre.solide = true;
    (autre as unknown as { avancer: () => void }).avancer = () => { /* suit l'autre */ };
    c.echos.push(autre);
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect(c.chocs).toBe(1);
  });
  it('se faire rattraper par l’arrière secoue, sans compter une collision', () => {
    const { v, c } = face(-14, 0, 40, 65);
    for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect(c.chocs).toBe(0);
    expect(v.vitesse).toBeGreaterThan(38);
  });
  it('prévient avant de percuter un écho devant', () => {
    const { v, c } = face(35, 0, 65, 40);
    v.avancer(dt, { direction: 0, gaz: 0, frein: 0, drift: false, nitro: false }); c.avancer(dt, v);
    expect(c.obstacle).toBe(c.echos[0]);
  });
  it('un contact de côté violent reste un choc', () => {
    const { v, c } = face(0, 2.6, 60, 60);
    v.trajectoire += .35;
    for (let i = 0; i < 60; i++) { v.avancer(dt, { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
    expect(c.chocs).toBe(1);
  });
  it('la série de frôlements rapporte de plus en plus', () => {
    const { v, c, e } = face(12, 2.7, 60, 40), gains: number[] = [];
    for (let k = 0; k < 5; k++) { v.nitro = 0; (c as unknown as { froler: (a: typeof e, b: typeof v) => void }).froler(e, v); gains.push(v.nitro); }
    expect(gains).toEqual([.15, .21, .28, .36, .36]);
  });
  it('à l’arrêt ou à contresens, l’écho se traverse', () => {
    for (const [vitesse, sens] of [[0, 1], [30, -1]]) {
      const { v, c } = face(sens > 0 ? -20 : 15, 0, vitesse, 60);
      if (sens < 0) v.trajectoire += Math.PI;
      for (let i = 0; i < 120; i++) { v.avancer(dt, { direction: 0, gaz: sens < 0 ? 1 : 0, frein: 0, drift: false, nitro: false }); c.avancer(dt, v); }
      expect(c.chocs).toBe(0);
    }
  });
  it('l’aspiration monte peu à peu et fait gagner de la vitesse', () => {
    const { v, c } = face(14, 0, 66, 66), seul = new Vehicule(piste);
    seul.placer(20, 0); seul.vitesse = 66;
    const cmd = { direction: 0, gaz: 1, frein: 0, drift: false, nitro: false };
    let quart = 0;
    for (let i = 0; i < 150; i++) { v.avancer(dt, cmd); seul.avancer(dt, cmd); c.avancer(dt, v); if (i === 30) quart = v.aspiration; }
    expect(quart).toBeGreaterThan(.1);
    expect(quart).toBeLessThan(.4);
    expect(v.vitesse).toBeGreaterThan(seul.vitesse + 3);
  });
  it('prévient quand un écho remonte derrière', () => {
    const { v, c } = face(-25, 1, 40, 60);
    v.avancer(dt, { direction: 0, gaz: 0, frein: 0, drift: false, nitro: false }); c.avancer(dt, v);
    expect(c.menace).toBe(c.echos[0]);
  });
  it('reculer sur la ligne ne valide pas de tour', () => {
    const { v, c } = preparer();
    v.placer(piste.longueur - 5, 0);
    c.avancer(dt, v);
    for (let k = 0; k < 6; k++) { v.placer(k % 2 ? piste.longueur - 5 : 5, 0); c.avancer(dt, v); }
    expect(c.tours).toHaveLength(0);
  });
});
