import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { doser } from '../src/coeur/direction';
import { Vehicule } from '../src/conduite/vehicule';
import { famille, voisinDe } from '../src/interface/manette';
import { CIRCUITS, Piste } from '../src/monde/piste';

const S = CONFIG.manette.sensibilites;

describe('stick de la manette', () => {
  it('ignore un stick mal centré, tourne du bon côté, et va toujours à fond', () => {
    expect(doser(.1, 30, false, S.normale)).toBe(0);
    for (const s of Object.values(S)) for (const v of [0, 40, 89]) { expect(doser(-1, v, false, s)).toBe(1); expect(doser(1, v, false, s)).toBe(-1); expect(doser(.96, v, false, s)).toBe(-1); }
  });
  it('est progressif et symétrique', () => {
    let avant = 0;
    for (let x = .2; x < .9; x += .1) { const d = doser(-x, 40, false, S.normale); expect(d).toBeGreaterThan(avant); expect(doser(x, 40, false, S.normale)).toBe(-d); avant = d; }
  });
  it('doux < normal < vif, et plus calme à haute vitesse', () => {
    const d = [S.douce, S.normale, S.vive].map((s) => doser(-.5, 40, false, s));
    expect(d[0]).toBeLessThan(d[1]); expect(d[1]).toBeLessThan(d[2]);
    expect(doser(-.5, 80, false, S.normale)).toBeLessThan(doser(-.5, 5, false, S.normale));
  });
});

describe('gâchettes', () => {
  const rouler = (gaz: number, frein = 0, depart = 0, s = 8) => {
    const v = new Vehicule(new Piste(CIRCUITS[0]));
    v.vitesse = depart;
    for (let i = 0; i < s * 120; i++) v.avancer(1 / 120, { direction: 0, gaz, frein, drift: false, nitro: false });
    return v.vitesse;
  };
  it('plus on presse, plus on accélère', () => {
    const v = [.25, .5, .75, 1].map((g) => rouler(g, 0, 0, 3));
    for (let i = 1; i < 4; i++) expect(v[i]).toBeGreaterThan(v[i - 1] * 1.05);
  });
  it('plus on presse, plus on freine', () => {
    expect(rouler(0, .4, 60, 1)).toBeGreaterThan(rouler(0, 1, 60, 1) + 3);
  });
});

describe('manette reconnue', () => {
  it('nomme les boutons selon la marque du port', () => {
    expect(famille('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(famille('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(famille('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
    expect(famille('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox');
    expect(famille('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(famille('Manette inconnue')).toBe('xbox');
  });
  it('déplace le choix vers le bouton le plus proche', () => {
    const b = (left: number, top: number) => ({ getBoundingClientRect: () => ({ left, top, right: left + 90, bottom: top + 40 }) });
    const [a, c, d] = [b(0, 0), b(100, 0), b(0, 60)], l = [a, c, d];
    expect(voisinDe(a, l, 'droite')).toBe(c);
    expect(voisinDe(a, l, 'bas')).toBe(d);
    expect(voisinDe(c, l, 'gauche')).toBe(a);
    expect(voisinDe(a, l, 'haut')).toBeNull();
  });
});
