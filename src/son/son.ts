import { CONFIG } from '../config';
import { borner, lisser } from '../coeur/maths';
import type { Vehicule } from '../conduite/vehicule';
import { COUCHES, DUREE_MESURE, preparerCouche } from './musique';

export interface EtatSon {
  /** Vitesse du temps : 1 = normale. */
  allure: number;
  gaz: boolean;
  /** Nombre de couches musicales. */
  couches: number;
  /** Part des bruits de conduite (réduite au replay, nulle à l'accueil). */
  conduite: number;
  /** Sous un pont : la pluie s'étouffe. */
  abrite: boolean;
  /** En tunnel (0 à 1) : le moteur résonne contre les murs. */
  tunnel: number;
}

interface Reglages { musique: number; effets: number; coupe: boolean }

/** Tous les sons du jeu, fabriqués par le navigateur : aucun fichier, aucune musique existante. */
export class Son {
  readonly reglages: Reglages = { ...CONFIG.son.depart };
  onChange = () => {};
  private c: AudioContext | null = null;
  private general!: GainNode;
  private final!: WaveShaperNode;
  private busEffets!: GainNode;
  private busMusique!: GainNode;
  private filtreMusique!: BiquadFilterNode;
  private bruit!: AudioBuffer;
  private moteur!: { osc: OscillatorNode[]; filtre: BiquadFilterNode; gain: GainNode };
  private canaux!: Record<'route' | 'pneus' | 'crissement' | 'pluie' | 'nitro' | 'vent', { gain: GainNode; filtre: BiquadFilterNode }>;
  private crisse!: OscillatorNode[];
  private readonly couches: { gain: GainNode; niveau: number; prete: boolean }[] = [];
  private tampons: Promise<AudioBuffer>[] | null = null;
  private debutMusique = 0;
  private rapport = 0;
  private nitroAvant = false;
  private resonance!: GainNode;
  private silence = false;

  constructor() {
    try {
      const d = JSON.parse(localStorage.getItem(CONFIG.son.cle) ?? 'null');
      for (const k of ['musique', 'effets'] as const) if (Number.isFinite(d?.[k])) this.reglages[k] = borner(d[k], 0, 1);
      this.reglages.coupe = d?.coupe === true;
    } catch { /* réglages illisibles : valeurs de départ */ }
  }

  get pret() { return this.c?.state === 'running'; }
  /** Pour les vérifications automatiques. */
  get contexte() { return this.c; }
  get sortie(): AudioNode | null { return this.c ? this.final : null; }

  /** Les navigateurs n'autorisent le son qu'après une touche ou un clic. */
  demarrer() {
    if (this.c) { if (!this.silence && this.c.state === 'suspended') void this.c.resume(); return; }
    let c: AudioContext;
    try { c = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    this.c = c;
    const gain = (v: number, vers: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(vers); return g; };
    const limite = c.createDynamicsCompressor();
    limite.threshold.value = -9; limite.ratio.value = 6; limite.attack.value = .004; limite.release.value = .18;
    // Dernier garde-fou : intact jusqu'à 0,7, puis arrondi en douceur sans jamais dépasser 0,98
    this.final = c.createWaveShaper();
    this.final.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 3, a = Math.abs(x); return Math.sign(x) * (a < .7 ? a : .7 + .28 * Math.tanh((a - .7) / .28)); });
    // La courbe couvre ±3 : l'entrée est réduite d'autant
    limite.connect(gain(1 / 3, this.final));
    this.final.connect(c.destination);
    this.general = gain(0, limite);
    this.busEffets = gain(1, this.general);
    this.busMusique = gain(1, this.general);
    this.filtreMusique = c.createBiquadFilter();
    this.filtreMusique.type = 'lowpass'; this.filtreMusique.frequency.value = 18000;
    this.filtreMusique.connect(this.busMusique);

    this.bruit = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.bruit.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const source = c.createBufferSource();
    source.buffer = this.bruit; source.loop = true; source.start();
    const canal = (type: BiquadFilterType, f: number, q: number) => {
      const filtre = c.createBiquadFilter(), g = gain(0, this.busEffets);
      filtre.type = type; filtre.frequency.value = f; filtre.Q.value = q;
      source.connect(filtre).connect(g);
      return { filtre, gain: g };
    };
    this.canaux = {
      route: canal('lowpass', 420, .5), pneus: canal('bandpass', 1150, 2.2), crissement: canal('bandpass', 760, 14),
      pluie: canal('highpass', 2600, .3), nitro: canal('bandpass', 700, .8), vent: canal('bandpass', 1500, .7),
    };

    // Moteur : trois harmoniques légèrement désaccordées, saturées, puis filtrées selon les gaz
    const courbe = new Float32Array(257);
    for (let i = 0; i < 257; i++) courbe[i] = Math.tanh((i / 128 - 1) * 2.6);
    const sature = c.createWaveShaper(), filtre = c.createBiquadFilter(), g = gain(0, this.busEffets), entree = c.createGain();
    sature.curve = courbe;
    filtre.type = 'lowpass'; filtre.Q.value = 1.3;
    entree.connect(sature).connect(filtre).connect(g);
    const osc = ([['sawtooth', .42], ['square', .26], ['sawtooth', .2], ['sine', .5]] as const).map(([type, v]) => {
      const o = c.createOscillator();
      o.type = type; o.frequency.value = 40;
      o.connect(gain(v, entree)); o.start();
      return o;
    });
    this.moteur = { osc, filtre, gain: g };
    // Tunnel : copie du moteur et des pneus renvoyée par les murs, muette dehors
    const n = Math.floor(c.sampleRate * 1.5), salle = c.createBuffer(2, n, c.sampleRate), echo = c.createConvolver();
    for (let k = 0; k < 2; k++) {
      const x = salle.getChannelData(k);
      for (let i = 0; i < n; i++) { const t = i / c.sampleRate; x[i] = (Math.random() * 2 - 1) * Math.exp(-t * 4.2) * (t < .012 ? 0 : 1); }
      // Premiers rebonds, d'un mur à l'autre
      [.021, .038, .061, .093].forEach((t, j) => { x[Math.floor((t + k * .004) * c.sampleRate)] += 5 * .68 ** j; });
    }
    echo.buffer = salle;
    this.resonance = c.createGain(); this.resonance.gain.value = 0;
    g.connect(this.resonance); this.canaux.pneus.gain.connect(this.resonance); this.canaux.nitro.gain.connect(this.resonance);
    this.resonance.connect(echo).connect(gain(1, this.busEffets));
    this.crisse = [1, 1.047].map((k) => {
      const o = c.createOscillator();
      o.type = 'triangle'; o.frequency.value = 690 * k;
      o.connect(gain(.22, this.canaux.crissement.gain)); o.start();
      return o;
    });
    this.appliquer();
    this.lancerMusique(c);
  }

  /** Calcule la musique à l'avance, dès l'écran-titre : le navigateur le permet avant même d'autoriser le son. */
  preparer() {
    // L'une après l'autre, pour ne pas charger le processeur
    let suite: Promise<unknown> = Promise.resolve();
    this.tampons ??= COUCHES.map((_, i) => { const p = suite.then(() => preparerCouche(i)); suite = p; return p; });
    return this.tampons;
  }

  /** Chaque couche joue dès qu'elle est prête, calée sur la même horloge. */
  private lancerMusique(c: AudioContext) {
    this.debutMusique = 0;
    this.preparer().forEach((p) => {
      const couche = { gain: c.createGain(), niveau: 0, prete: false };
      couche.gain.gain.value = 0;
      this.couches.push(couche);
      void p.then((b) => {
        const t = c.currentTime + .05;
        this.debutMusique ||= t;
        const s = c.createBufferSource();
        s.buffer = b; s.loop = true;
        s.connect(couche.gain).connect(this.filtreMusique);
        s.start(t, (t - this.debutMusique) % b.duration);
        couche.prete = true;
      });
    });
  }

  /** Une couche entre au début de la mesure suivante : toujours en rythme. */
  private reglerCouches(n: number) {
    const c = this.c!;
    this.couches.forEach((k, i) => {
      const vise = i < n ? 1 : 0;
      if (vise === k.niveau || !k.prete) return;
      k.niveau = vise;
      const m = Math.max(0, Math.ceil((c.currentTime - this.debutMusique) / DUREE_MESURE)), t = vise ? this.debutMusique + m * DUREE_MESURE : c.currentTime;
      k.gain.gain.cancelScheduledValues(c.currentTime);
      k.gain.gain.setTargetAtTime(vise, Math.max(t, c.currentTime), vise ? .06 : .4);
    });
  }

  private regler(p: AudioParam, v: number, tau = .05) { p.setTargetAtTime(v, this.c!.currentTime, tau); }

  mettreAJour(v: Vehicule, e: EtatSon) {
    if (!this.pret) return;
    const vit = Math.abs(v.vitesse), K = this.canaux, N = e.conduite, lent = lisser(.2, 1, e.allure);
    this.reglerCouches(e.couches);
    this.regler(this.filtreMusique.frequency, e.allure < .8 ? 700 : 18000, e.allure < .8 ? .08 : .25);

    // Boîte à six rapports : le régime retombe à chaque passage
    const R = CONFIG.son.rapports;
    if (vit > R[this.rapport] && this.rapport < R.length - 1) this.rapport++;
    else if (this.rapport > 0 && vit < R[this.rapport - 1] * .86) this.rapport--;
    let regime = .2 + .8 * borner(vit / R[this.rapport], 0, 1.05);
    // À l'arrêt, on peut faire monter les tours
    if (vit < 3) regime = e.gaz ? .62 : .2;
    const f = (34 + 118 * regime) * (.55 + .45 * lent) * (v.nitroActive ? 1.06 : 1), effort = (e.gaz || v.nitroActive ? 1 : .35);
    [1, .5, 1.503, .25].forEach((k, i) => this.regler(this.moteur.osc[i].frequency, f * k * 2, .045));
    this.regler(this.moteur.filtre.frequency, (260 + 2100 * regime * effort + (v.nitroActive ? 900 : 0)) * lent, .07);
    this.regler(this.moteur.gain.gain, N * (.055 + .10 * effort * (.5 + .5 * regime)), .06);

    this.regler(this.resonance.gain, e.tunnel * 1.5, .09);
    const travers = lisser(.12, .5, Math.abs(v.glisse)) * lisser(8, 22, vit);
    this.regler(K.route.gain.gain, N * .34 * lisser(0, 70, vit), .1);
    this.regler(K.route.filtre.frequency, 260 + vit * 9, .1);
    this.regler(K.pneus.gain.gain, N * (.05 * lisser(5, 60, vit) + .34 * travers), .05);
    this.regler(K.crissement.gain.gain, N * .13 * travers, .06);
    const fc = 640 + 190 * travers + vit * 1.4;
    this.regler(K.crissement.filtre.frequency, fc, .09);
    this.crisse.forEach((o, i) => this.regler(o.frequency, fc * (i ? 1.047 : 1) * (.6 + .4 * lent), .09));
    // Sous le pont, la pluie s'étouffe
    this.regler(K.pluie.gain.gain, (e.abrite ? .012 * (1 - e.tunnel) : .050) * (.55 + .45 * lent), .12);
    this.regler(K.vent.gain.gain, N * (.10 * lisser(35, 85, vit) + .16 * v.aspiration), .12);
    this.regler(K.vent.filtre.frequency, 900 + vit * 14 + 700 * v.aspiration, .12);
    this.regler(K.nitro.gain.gain, v.nitroActive ? N * .34 : 0, v.nitroActive ? .05 : .16);
    if (v.nitroActive && !this.nitroAvant && N > 0) this.souffle(260, 3200, .55, .40 * N);
    this.nitroAvant = v.nitroActive;
  }

  /** Bruit filtré qui balaie les fréquences, de gauche à droite si besoin. */
  private souffle(de: number, a: number, d: number, force: number, pan = 0, panFin = pan) {
    const c = this.c!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = this.bruit; s.loop = true;
    f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(de, t);
    f.frequency.exponentialRampToValueAtTime(a, t + d * .45);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, de * .7), t + d);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(force, t + d * .4);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(panFin, t + d);
    s.connect(f).connect(g).connect(p).connect(this.busEffets);
    s.start(t, Math.random()); s.stop(t + d + .03);
  }

  private ton(f: number, d: number, force: number, type: OscillatorType = 'triangle', retard = 0, fin = f) {
    const c = this.c!, t = c.currentTime + retard, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (fin !== f) o.frequency.exponentialRampToValueAtTime(fin, t + d);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(force, t + .008);
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(this.busEffets);
    o.start(t); o.stop(t + d + .03);
  }

  /** `cote` : -1 à gauche, +1 à droite. */
  frolement(cote: number, serie: number) {
    if (!this.pret) return;
    this.souffle(420, 3600, .62, .85, cote * .9, -cote * .5);
    // L'accord monte et s'étoffe avec la série
    const rang = Math.min(serie, 4);
    [0, 4, 7, 12, 16, 19].slice(0, 2 + rang).forEach((n, i) => this.ton(880 * 2 ** ((n + (rang - 1) * 2) / 12), .22 + .05 * rang, .08 + .015 * rang, 'triangle', .05 + i * .05));
    if (rang > 2) this.ton(70, .5, .16 * rang, 'sine', 0, 48);
    if (rang > 3) this.souffle(300, 6000, .9, .45, -.5, .5);
  }
  /** Carrosseries qui frottent. */
  frottement(cote: number) {
    if (!this.pret) return;
    this.souffle(3100, 1700, .30, .42, cote * .6);
    this.ton(170, .14, .22, 'sine', 0, 90);
  }
  choc(force: number) {
    if (!this.pret) return;
    const f = borner(force, .25, 1);
    this.ton(125, .28, .75 * f, 'sine', 0, 42);
    this.souffle(2300, 900, .22, .8 * f);
  }
  naissance() {
    if (!this.pret) return;
    this.souffle(180, 5200, 1.15, .5, -.4, .4);
    this.ton(55, .9, .5, 'sine', 0, 110);
    [57, 64, 69, 76, 81, 88].forEach((n, i) => this.ton(440 * 2 ** ((n - 69) / 12), .5, .09, 'triangle', i * .06));
  }
  bip(depart: boolean) {
    if (!this.pret) return;
    this.ton(depart ? 880 : 440, depart ? .8 : .24, .26, 'square');
    this.ton(depart ? 1318 : 660, depart ? .8 : .2, .14, 'triangle');
  }
  /** Relais et montée électrique des phares. */
  allumage() {
    if (!this.pret) return;
    for (const r of [0, .13, .30]) this.ton(1900, .025, .16, 'square', r);
    this.ton(90, .7, .16, 'sawtooth', .30, 360);
  }
  arrivee() {
    if (!this.pret) return;
    [57, 64, 69, 73, 76].forEach((n) => this.ton(440 * 2 ** ((n - 69) / 12), 2.4, .10, 'sawtooth'));
    this.souffle(300, 2600, 1.6, .5);
  }

  /** Fige tout pendant la pause ou quand l'onglet est caché. */
  suspendre(oui: boolean) {
    this.silence = oui;
    if (!this.c) return;
    void (oui ? this.c.suspend() : this.c.resume());
  }

  changer(r: Partial<Reglages>) {
    Object.assign(this.reglages, r);
    try { localStorage.setItem(CONFIG.son.cle, JSON.stringify(this.reglages)); } catch { /* stockage refusé */ }
    this.appliquer();
    this.onChange();
  }

  private appliquer() {
    if (!this.c) return;
    const r = this.reglages, t = this.c.currentTime;
    // Oreille humaine : un curseur au carré paraît régulier.
    this.general.gain.setTargetAtTime(r.coupe ? 0 : .9, t, .02);
    this.busMusique.gain.setTargetAtTime(r.musique ** 2 * 1.5, t, .02);
    this.busEffets.gain.setTargetAtTime(r.effets ** 2 * 1.5, t, .02);
  }
}
