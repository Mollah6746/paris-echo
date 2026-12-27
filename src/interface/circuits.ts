import { CONFIG } from '../config';
import { Records } from '../course/records';
import { CIRCUITS, Piste, type DefinitionPiste } from '../monde/piste';
import { duree } from './affichage';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
interface Carte { d: DefinitionPiste; bouton: HTMLButtonElement; temps: HTMLElement; ctx: CanvasRenderingContext2D; trace: [number, number, number][]; r: number; duree: number }

/** Cartes de l'écran-titre : tracé en relief qui tourne, voitures en course et meilleurs temps. */
export class ChoixCircuit {
  /** Un circuit est en cours de construction. */
  occupe = false;
  private readonly cartes: Carte[];
  private t = 0;
  private attente = 0;

  constructor(private readonly zone: HTMLElement, private actuel: Piste, private readonly choisir: (d: DefinitionPiste) => void) {
    this.cartes = CIRCUITS.map((d) => {
      const p = d === actuel.definition ? actuel : new Piste(d), bouton = document.createElement('button'), toile = document.createElement('canvas');
      const nom = document.createElement('strong'), resume = document.createElement('span'), temps = document.createElement('span');
      toile.width = 660; toile.height = 300;
      toile.setAttribute('aria-hidden', 'true');
      nom.textContent = d.nom; resume.textContent = d.resume; temps.className = 'temps';
      bouton.type = 'button'; bouton.className = 'circuit';
      bouton.append(toile, nom, resume, temps);
      bouton.addEventListener('click', () => this.prendre(d));
      zone.append(bouton);
      const n = 160, cx = (Math.min(...p.x) + Math.max(...p.x)) / 2, cz = (Math.min(...p.z) + Math.max(...p.z)) / 2, trace: Carte['trace'] = [];
      for (let i = 0; i < n; i++) { const k = Math.floor((i / n) * p.n); trace.push([p.x[k] - cx, p.hauteur(p.x[k], p.z[k]), p.z[k] - cz]); }
      return { d, bouton, temps, ctx: toile.getContext('2d')!, trace, r: Math.max(...trace.map(([x, , z]) => Math.hypot(x, z))), duree: p.longueur / 52 };
    });
    this.actualiser();
  }

  /** Relit les meilleurs temps et marque le circuit choisi. */
  actualiser() {
    for (const c of this.cartes) {
      const r = new Records(c.d.cle), b = document.createElement('b');
      c.bouton.setAttribute('aria-pressed', String(c.d === this.actuel.definition));
      b.textContent = r.tour ? duree(r.tour.temps) : '–';
      c.temps.replaceChildren('Meilleur tour', b);
    }
  }

  /** Circuit changé ailleurs (épreuve). */
  suivre(p: Piste) { this.actuel = p; this.actualiser(); }

  voisin(sens: number) {
    const i = CIRCUITS.indexOf(this.actuel.definition);
    this.prendre(CIRCUITS[(i + sens + CIRCUITS.length) % CIRCUITS.length]);
  }

  private prendre(d: DefinitionPiste) {
    if (this.occupe || d === this.actuel.definition) return;
    this.occupe = true;
    this.zone.classList.add('occupe');
    this.actuel = { definition: d } as Piste;
    this.actualiser();
    // Laisse la carte s'allumer avant de construire le décor
    requestAnimationFrame(() => setTimeout(() => {
      this.choisir(d);
      this.occupe = false;
      this.zone.classList.remove('occupe');
    }, 0));
  }

  dessiner(dt: number) {
    this.t += dt;
    if ((this.attente -= dt) > 0) return;
    this.attente = 1 / 24;
    for (const k of this.cartes) {
      const { ctx: c, trace, r } = k, L = 660, H = 300, a = this.t * .22 + .5, sin = Math.sin(a), cos = Math.cos(a), e = 265 / r, n = trace.length;
      // Vue plongeante ; le relief est exagéré pour se lire d'un coup d'œil
      const pt = ([x, y, z]: readonly [number, number, number], sol = false): [number, number] => {
        const u = x * cos - z * sin, v = x * sin + z * cos, f = 1 / (1 + v * .00055);
        return [L / 2 - u * e * f, H * .62 - v * e * .40 * f - (sol ? 0 : y * e * 1.7 * f)];
      };
      const chemin = () => { c.beginPath(); trace.forEach((q) => c.lineTo(...pt(q))); c.closePath(); };
      c.clearRect(0, 0, L, H);
      c.lineJoin = 'round';
      if (trace.some((q) => q[1] > 1)) for (let i = 0; i < n; i++) {
        const [x0, y0] = pt(trace[i]), [x1, y1] = pt(trace[(i + 1) % n]), [x2, y2] = pt(trace[(i + 1) % n], true), [x3, y3] = pt(trace[i], true);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x3, y3); c.closePath();
        c.fillStyle = 'rgba(80, 96, 200, .20)'; c.fill();
      }
      chemin(); c.strokeStyle = 'rgba(25, 227, 255, .20)'; c.lineWidth = 20; c.stroke();
      chemin(); c.strokeStyle = '#9fb4ee'; c.lineWidth = 6; c.stroke();
      const place = (d: number) => { const f = ((((this.t - d) / k.duree) % 1 + 1) % 1) * n, i = Math.floor(f), g = f - i, p = trace[i], q = trace[(i + 1) % n]; return pt([p[0] + (q[0] - p[0]) * g, p[1] + (q[1] - p[1]) * g, p[2] + (q[2] - p[2]) * g]); };
      // Quatre échos, puis la voiture, chacun avec sa traîne
      [...CONFIG.echos.couleurs.map((x, i) => [hex(x), -.8 - i * .75] as const), ['#ffffff', 0] as const].forEach(([couleur, d]) => {
        c.strokeStyle = c.fillStyle = couleur; c.lineWidth = 7; c.globalAlpha = .55;
        c.beginPath(); for (let s = 0; s <= 6; s++) c.lineTo(...place(d + s * .12)); c.stroke();
        c.globalAlpha = 1;
        c.beginPath(); c.arc(...place(d), couleur === '#ffffff' ? 10 : 8, 0, 7); c.fill();
      });
    }
  }
}
