import { hasard } from '../coeur/maths';

/**
 * Musique originale, entièrement calculée : cinq couches de même durée, préparées une seule fois
 * pendant l'introduction. En course il ne reste que cinq boucles à lire, donc presque aucun calcul.
 */
const BPM = 112, MESURES = 8, PAS = 60 / BPM / 4;
export const DUREE_BOUCLE = MESURES * 16 * PAS;
export const DUREE_MESURE = 16 * PAS;
export const COUCHES = ['nappe', 'basse', 'batterie', 'mélodie', 'final'] as const;
/** Niveau visé de chaque couche dans le mélange. */
const NIVEAUX = [.34, .38, .46, .30, .26];

/** Une mesure par accord : fondamentale de basse, puis notes de la nappe (numéros MIDI). */
const ACCORDS: readonly (readonly [number, readonly number[]])[] = [
  [45, [57, 60, 64, 71]], [41, [57, 60, 65, 67]], [48, [55, 60, 64, 71]], [43, [55, 59, 62, 69]],
  [45, [57, 60, 64, 71]], [41, [57, 60, 65, 69]], [38, [57, 62, 65, 72]], [40, [56, 59, 64, 71]],
];
/** Mélodie : mesure, pas, note, durée en pas. */
const MELODIE: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 76, 6], [0, 6, 79, 2], [0, 8, 83, 8], [1, 0, 81, 6], [1, 6, 79, 4], [1, 10, 76, 6],
  [2, 0, 79, 4], [2, 4, 76, 4], [2, 8, 74, 8], [3, 2, 71, 2], [3, 4, 74, 4], [3, 8, 79, 8],
  [4, 0, 76, 6], [4, 6, 79, 2], [4, 8, 84, 8], [5, 0, 81, 8], [5, 8, 84, 4], [5, 12, 81, 4],
  [6, 0, 77, 4], [6, 4, 81, 4], [6, 8, 86, 8], [7, 0, 83, 6], [7, 6, 80, 4], [7, 10, 76, 6],
];

const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

class Table {
  readonly bruit: AudioBuffer;
  /** Bruit et salles, calculés une fois pour toutes les mesures. */
  private static readonly gardes = new Map<string, AudioBuffer>();
  private static garder(cle: string, creer: () => AudioBuffer) {
    let b = this.gardes.get(cle);
    if (!b) this.gardes.set(cle, b = creer());
    return b;
  }

  constructor(readonly c: OfflineAudioContext) {
    this.bruit = Table.garder('bruit', () => {
      const r = hasard(12), b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
      return b;
    });
  }

  /** Salle artificielle : un bruit qui s'éteint. */
  salle(s: number, sortie: AudioNode, niveau: number) {
    const { c } = this, b = Table.garder(`salle${s}`, () => {
      const n = Math.floor(s * c.sampleRate), t = c.createBuffer(2, n, c.sampleRate), r = hasard(8);
      for (let k = 0; k < 2; k++) { const d = t.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * (1 - i / n) ** 2.4; }
      return t;
    });
    const v = c.createConvolver(), g = c.createGain();
    v.buffer = b; g.gain.value = niveau;
    v.connect(g).connect(sortie);
    return v;
  }

  note(sortie: AudioNode, t: number, midi: number, d: number, o: { type?: OscillatorType; force?: number; coupe?: number; pointe?: number; q?: number; attaque?: number; chute?: number; ecart?: number; pan?: number }) {
    const { c } = this, { type = 'sawtooth', force = .2, coupe = 1200, pointe = coupe, q = 1, attaque = .005, chute = .08, ecart = 8, pan = 0 } = o;
    const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(pointe, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, coupe), t + Math.min(d, .28));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(force, t + attaque);
    g.gain.setValueAtTime(force, t + Math.max(attaque, d - .01));
    g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(attaque, d - .01) + chute);
    p.pan.value = pan;
    for (const e of ecart ? [-ecart, ecart] : [0]) {
      const s = c.createOscillator();
      s.type = type; s.frequency.value = hz(midi); s.detune.value = e;
      s.connect(f); s.start(t); s.stop(t + d + chute + .05);
    }
    f.connect(g).connect(p).connect(sortie);
  }

  frappe(sortie: AudioNode, t: number, d: number, force: number, filtre: BiquadFilterType, f: number, q = .7) {
    const { c } = this, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.bruit; b.type = filtre; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(force, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    s.connect(b).connect(g).connect(sortie);
    s.start(t, (t * 7.31) % .5); s.stop(t + d + .02);
  }

  grosseCaisse(sortie: AudioNode, t: number, force: number) {
    const { c } = this, s = c.createOscillator(), g = c.createGain();
    s.frequency.setValueAtTime(150, t);
    s.frequency.exponentialRampToValueAtTime(46, t + .09);
    g.gain.setValueAtTime(force, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + .34);
    s.connect(g).connect(sortie);
    s.start(t); s.stop(t + .36);
  }
}

/** Écrit une mesure de la couche demandée. */
function ecrire(couche: number, mesure: number, k: Table, sortie: AudioNode, salle: AudioNode) {
  const a = (_m: number, p: number) => p * PAS;
  const deux = k.c.createGain();
  deux.connect(sortie); deux.connect(salle);
  const m = mesure, [basse, notes] = ACCORDS[m];
  {
    if (couche === 0) {
      // Nappe qui respire au rythme de la grosse caisse
      const g = k.c.createGain();
      g.connect(deux);
      for (let b = 0; b < 4; b++) { g.gain.setValueAtTime(.45, a(m, b * 4)); g.gain.linearRampToValueAtTime(1, a(m, b * 4 + 3)); }
      notes.forEach((n, i) => k.note(g, a(m, 0), n, DUREE_MESURE * .96, { force: .10, coupe: 1500, pointe: 500, attaque: .12, chute: .3, ecart: 11, pan: (i - 1.5) * .45 }));
      k.note(sortie, a(m, 0), basse - 12, DUREE_MESURE * .9, { type: 'triangle', force: .34, coupe: 300, ecart: 0, attaque: .03 });
      for (const p of [0, 8]) k.grosseCaisse(sortie, a(m, p), .5);
    } else if (couche === 1) {
      const motif = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 12, 10, 12];
      motif.forEach((n, p) => k.note(sortie, a(m, p), basse + n - 12 + (n === 10 ? 2 : 0), PAS * .7, { force: p % 4 ? .26 : .34, coupe: 260, pointe: 1500, q: 5, chute: .05, ecart: 6 }));
      for (let p = 2; p < 16; p += 4) k.frappe(sortie, a(m, p), .06, .16, 'highpass', 7500);
    } else if (couche === 2) {
      for (const p of [0, 4, 8, 12]) k.grosseCaisse(sortie, a(m, p), .95);
      for (const p of [4, 12]) {
        k.frappe(deux, a(m, p), .19, .55, 'bandpass', 1900, .5);
        k.note(deux, a(m, p), 52, .05, { type: 'triangle', force: .32, coupe: 2000, ecart: 0, chute: .07 });
      }
      for (let p = 0; p < 16; p++) k.frappe(sortie, a(m, p), p % 4 === 2 ? .12 : .035, p % 2 ? .08 : .13, 'highpass', 8200);
      if (m % 4 === 3) [52, 50, 47, 43].forEach((n, i) => k.note(deux, a(m, 12 + i), n, .08, { type: 'sine', force: .45, coupe: 900, ecart: 0, chute: .14, pan: (i - 1.5) * .4 }));
    } else if (couche === 3) {
      // Arpège régulier sous la mélodie
      for (let p = 0; p < 16; p += 2) k.note(deux, a(m, p), notes[(p / 2) % 4] + 12, PAS * .8, { type: 'square', force: .05, coupe: 1300, pointe: 3200, q: 3, ecart: 5, pan: p % 4 ? .5 : -.5 });
    } else {
      for (let p = 0; p < 16; p++) k.note(deux, a(m, p), notes[[0, 2, 1, 3][p % 4]] + (p % 8 > 3 ? 24 : 12), PAS * .55, { force: .07, coupe: 1800, pointe: 5200, q: 4, ecart: 7, pan: p % 2 ? .65 : -.65 });
      for (const p of [2, 6, 10, 14]) k.frappe(sortie, a(m, p), .16, .15, 'highpass', 6800);
      if (m % 4 === 0) k.frappe(deux, a(m, 0), 1.3, .34, 'highpass', 4200);
    }
  }
  if (couche === 3 || couche === 4) for (const [q, p, n, d] of MELODIE) {
    if (q !== m) continue;
    if (couche === 3) k.note(deux, a(m, p), n, d * PAS * .92, { force: .15, coupe: 2300, pointe: 3600, q: 2, attaque: .02, chute: .16, ecart: 9 });
    else k.note(deux, a(m, p), n - 12, d * PAS * .9, { type: 'square', force: .08, coupe: 1700, attaque: .02, chute: .16, ecart: 12, pan: .3 });
  }
}

/** Durée laissée aux résonances après chaque mesure (s). */
const QUEUE = 1.9;
const FREQUENCE = 44100;
/** Gain qui amène la crête de chaque couche au niveau voulu. Mesuré par outils/son.mjs : la musique est toujours la même. */
export const GAINS = [1.42, 1.4, .64, 2.92, 1.73];

/** Rend la main au jeu : aucune étape du calcul ne doit retarder une image. */
const souffler = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Calcule une couche, mesure par mesure : bien plus rapide qu'une longue boucle, car peu de notes existent à la fois.
 * Les résonances débordent sur la mesure suivante, et celles de la fin retombent sur le début : la boucle est invisible.
 */
export async function preparerCouche(couche: number, gain = GAINS[couche] * NIVEAUX[couche]): Promise<AudioBuffer> {
  const n = Math.round(DUREE_BOUCLE * FREQUENCE), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: FREQUENCE });
  for (let m = 0; m < MESURES; m++) {
    await souffler();
    const c = new OfflineAudioContext(2, Math.ceil((DUREE_MESURE + QUEUE) * FREQUENCE), FREQUENCE), k = new Table(c), sortie = c.createGain();
    sortie.gain.value = gain;
    sortie.connect(c.destination);
    ecrire(couche, m, k, sortie, k.salle(couche === 2 ? .35 : 1.5, sortie, couche === 2 ? .5 : .32));
    const rendu = await c.startRendering(), debut = Math.round(m * DUREE_MESURE * FREQUENCE);
    for (let v = 0; v < 2; v++) {
      await souffler();
      const x = rendu.getChannelData(v), d = b.getChannelData(v);
      for (let i = 0, j = debut; i < x.length; i++) { d[j] += x[i]; if (++j === n) j = 0; }
    }
  }
  return b;
}
