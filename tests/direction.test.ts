import { describe, expect, it } from 'vitest';
import { braquage, inclinaison } from '../src/coeur/direction';

describe('joystick', () => {
  it('à gauche tourne à gauche, à droite tourne à droite, au centre tout droit', () => {
    expect(braquage(-1, 0, false, 'normale')).toBe(1);
    expect(braquage(1, 0, false, 'normale')).toBe(-1);
    expect(braquage(.05, 0, false, 'normale')).toBe(0);
  });
  it('est progressif, et symétrique', () => {
    let avant = 0;
    for (let k = .1; k <= 1; k += .1) { const d = braquage(-k, 30, false, 'normale'); expect(d).toBeGreaterThan(avant); expect(braquage(k, 30, false, 'normale')).toBe(-d); avant = d; }
  });
  it('moins sensible à haute vitesse, plus vif en drift, et toujours à fond en bout de course', () => {
    const demi = (v: number, drift: boolean) => braquage(-.5, v, drift, 'normale');
    expect(demi(72, false)).toBeLessThan(demi(10, false) * .75);
    expect(demi(40, true)).toBeGreaterThan(demi(40, false) * 1.3);
    expect(braquage(-1, 89, false, 'normale')).toBe(1);
  });
  it('douce < normale < vive', () => {
    const d = (['douce', 'normale', 'vive'] as const).map((s) => braquage(-.5, 40, false, s));
    expect(d[0]).toBeLessThan(d[1]);
    expect(d[1]).toBeLessThan(d[2]);
  });
});

/** Valeurs du capteur pour un téléphone en paysage, penché en arrière de `recul`, tourné de `roulis` vers la droite. */
function capteur(roulis: number, recul: number, ecran: number) {
  const r = Math.PI / 180, haut = Math.cos(recul * r), droite = -Math.sin(roulis * r) * haut, ciel = Math.cos(roulis * r) * haut, z = Math.sin(recul * r), e = ecran * r;
  const x = droite * Math.cos(e) + ciel * Math.sin(e), y = -droite * Math.sin(e) + ciel * Math.cos(e);
  // Bornes du navigateur : beta sur 360°, gamma sur 180°
  let gamma = Math.atan2(-x, z), beta = Math.asin(y);
  if (Math.abs(gamma) > Math.PI / 2) { gamma -= Math.sign(gamma) * Math.PI; beta = Math.PI - beta; }
  return [beta / r, gamma / r, ecran] as const;
}

describe('inclinaison', () => {
  for (const ecran of [90, 270, -90]) it(`le volant répond dans le bon sens, écran à ${ecran}°`, () => {
    for (const recul of [0, 30, 60]) {
      expect(inclinaison(...capteur(0, recul, ecran))).toBeCloseTo(0, 5);
      expect(inclinaison(...capteur(20, recul, ecran))).toBeGreaterThan(10);
      expect(inclinaison(...capteur(-20, recul, ecran))).toBeLessThan(-10);
    }
    expect(inclinaison(...capteur(20, 0, ecran))).toBeCloseTo(20, 5);
  });
});
