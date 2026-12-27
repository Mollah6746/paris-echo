import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { hasard } from '../coeur/maths';
import { colorer } from './geometrie';
import type { Piste } from './piste';

const FIN = 1.12, TRAVEES = 22, Y = new Vector3(0, 1, 0);
const PIERRE = new Color(0xb4aaa0), CLAIRE = new Color(0xcbc2b8), SOMBRE = new Color(0x6e6862), CYAN = new Color(CONFIG.palette.cyan), CHAUD = new Color(0xffa850), DORE = new Color(0xffc890);

/** Rang d'un profil : avancée devant l'axe de l'aile, hauteur, couleur et lumière propre. */
type Rang = [avance: number, y: number, c: Color, emis: number];

/**
 * Les deux ailes du palais, d'un seul tenant : corniche et ligne de néon continues, colonnes, hautes baies éclairées.
 * Le sommet reste horizontal ; c'est le soubassement qui rattrape la pente des jardins.
 */
export function ailes(piste: Piste): BufferGeometry {
  const pieces: BufferGeometry[] = [], r = hasard(1937);
  // Le matériau ajoute à tout l'objet la hauteur du terrain à l'origine
  const sol = piste.hauteur(0, 0);
  for (const s of [1, -1]) {
    const point = (a: number) => new Vector3(s * (37 + 92.5 * (1 - Math.cos(a))), 0, -128 + 96 * Math.sin(a));
    /** Point de l'aile et direction de sa façade, tournée vers les jardins. */
    const repere = (a: number) => { const p = point(a), t = point(a + .001).sub(point(a - .001)).normalize(); return { p, n: new Vector3(-s * t.z, 0, s * t.x) }; };
    const niveau = piste.hauteur(s * 34, -128) - sol + .6, n = 66;
    let bas = Infinity;
    for (let i = 0; i <= n; i++) { const { p, n: f } = repere(i / n * FIN); bas = Math.min(bas, piste.hauteur(p.x + f.x * 5, p.z + f.z * 5) - sol - 1.5); }

    const coupes = Array.from({ length: n + 1 }, (_, i) => repere(i / n * FIN));
    /** Étire un profil le long de l'aile, sans marche ni raccord. */
    const etirer = (...rangs: Rang[]) => {
      const pos: number[] = [], nor: number[] = [], col: number[] = [], emi: number[] = [];
      for (let k = 0; k < rangs.length - 1; k++) {
        const A = rangs[k], B = rangs[k + 1], da = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(da, dy);
        for (let i = 0; i < n; i++) {
          const [c, d] = s > 0 ? [coupes[i], coupes[i + 1]] : [coupes[i + 1], coupes[i]];
          for (const [q, g] of [[c, A], [d, A], [d, B], [c, A], [d, B], [c, B]] as [typeof c, Rang][]) {
            pos.push(q.p.x + q.n.x * g[0], g[1], q.p.z + q.n.z * g[0]);
            nor.push(q.n.x * dy / l, -da / l, q.n.z * dy / l);
            col.push(g[2].r, g[2].g, g[2].b);
            emi.push(g[3]);
          }
        }
      }
      const b = new BufferGeometry();
      b.setAttribute('position', new Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new Float32BufferAttribute(nor, 3));
      b.setAttribute('color', new Float32BufferAttribute(col, 3)); b.setAttribute('emis', new Float32BufferAttribute(emi, 1));
      b.setAttribute('uv', new Float32BufferAttribute(new Float32Array(pos.length / 3 * 2).fill(-1), 2));
      pieces.push(b);
    };
    // Soubassement, marche, mur, puis corniche et toit
    etirer([4.7, bas, SOMBRE, .02], [4.5, niveau - .5, PIERRE, .06], [4.9, niveau - .5, PIERRE, .06], [4.9, niveau, CLAIRE, .10], [1.8, niveau, CLAIRE, .10]);
    etirer([1.8, niveau, DORE, .20], [1.8, niveau + 4, PIERRE, .10], [1.8, niveau + 11.4, PIERRE, .05]);
    etirer([3.7, niveau + 11.4, CLAIRE, .10], [3.7, niveau + 12.7, CLAIRE, .08], [4.3, niveau + 12.9, CLAIRE, .10], [4.3, niveau + 14.5, CLAIRE, .08], [-5, niveau + 14.7, SOMBRE, .02]);
    etirer([1.8, niveau + 11.4, DORE, .16], [3.7, niveau + 11.4, DORE, .10]);
    // Ligne de néon : ses bords s'éteignent en douceur, elle reste lisse de loin
    const neon = (y: number, a: number, force: number) => etirer([a, y - .45, PIERRE, .06], [a + .02, y - .08, CYAN, force], [a + .02, y + .08, CYAN, force], [a, y + .45, PIERRE, .06]);
    neon(niveau + 13.6, 4.33, 1.7);
    // Joints horizontaux du soubassement
    for (let y = niveau - 2; y > bas + 1; y -= 1.5) etirer([4.72, y, SOMBRE, 0], [4.72, y + .16, SOMBRE, 0]);

    const placer = (g: BufferGeometry, a: number) => { const { p, n: f } = repere(a); pieces.push(g.applyMatrix4(new Matrix4().compose(p.setY(niveau), new Quaternion().setFromAxisAngle(Y, Math.atan2(f.x, f.z)), new Vector3(1, 1, 1)))); };
    /** Lumière propre qui varie avec la hauteur : un projecteur au pied, une baie plus vive en bas. */
    const degrader = (g: BufferGeometry, y0: number, e0: number, y1: number, e1: number) => { const p = g.attributes.position, e = g.attributes.emis; for (let i = 0; i < p.count; i++) e.setX(i, e0 + (e1 - e0) * Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)))); return g; };
    const colonne = (x: number, z = 3) => [
      degrader(colorer(new CylinderGeometry(.44, .52, 10.2, 10, 2, true).translate(x, 5.7, z), 0xd2c8bc), 0, .42, 9, .08),
      colorer(new BoxGeometry(1.35, .6, 1.35).translate(x, .3, z), 0xc4bab0, .12), colorer(new BoxGeometry(1.4, .6, 1.4).translate(x, 11.1, z), 0xcbc2b8, .12),
    ];
    for (let i = 0; i < TRAVEES; i++) {
      const a = (i + .5) / TRAVEES * FIN, vive = r() < .16 ? .28 : .7 + r() * .35, b = [
        colorer(new BoxGeometry(3, 9.4, .24).translate(0, 5.6, 1.86), 0xb8aea4, .12),
        degrader(colorer(new BoxGeometry(2.5, 8.8, .2), r() < .2 ? 0xffc88c : CHAUD.getHex()).translate(0, 5.6, 1.94), 1.2, vive, 10, vive * .5),
        ...colonne(-2.05), ...colonne(2.05),
      ];
      for (const y of [3.4, 5.6, 7.8]) b.push(colorer(new BoxGeometry(2.6, .13, .16).translate(0, y, 2.06), 0x2c2430));
      for (const x of [-.62, 0, .62]) b.push(colorer(new BoxGeometry(.09, 8.8, .16).translate(x, 5.6, 2.06), 0x2c2430));
      placer(mergeGeometries(b)!, a);
    }
    // Un pavillon ferme chaque bout de l'aile
    for (const a of [-.03, FIN + .03]) {
      const h = niveau - bas, b = [
        colorer(new BoxGeometry(9.4, h + 16.4, 10.4).translate(0, (16.4 - h) / 2, -.2), 0xb4aaa0, .06), colorer(new BoxGeometry(10.2, .8, 11.2).translate(0, 16.6, -.2), 0xcbc2b8, .10),
        ...colonne(-3.6, 5.6), ...colonne(3.6, 5.6), colorer(new BoxGeometry(9.8, 1.6, 2).translate(0, 12.2, 5.4), 0xcbc2b8, .10), colorer(new BoxGeometry(9.8, h + .2, 2).translate(0, -h / 2, 5.4), 0x9a9088, .05),
        colorer(new BoxGeometry(4.6, 9.8, .3).translate(0, 5.6, 5.02), 0xc4bab0, .14), degrader(colorer(new BoxGeometry(3.8, 9.2, .3).translate(0, 5.5, 5.1), CHAUD.getHex()), 1, 1, 10, .5),
        colorer(new BoxGeometry(9.5, .16, .16).translate(0, 15.3, 5.02), CYAN.getHex(), 1.5),
      ];
      for (const x of [-.95, 0, .95]) b.push(colorer(new BoxGeometry(.12, 9.2, .2).translate(x, 5.5, 5.26), 0x2c2430));
      for (const y of [3.4, 5.6, 7.8]) b.push(colorer(new BoxGeometry(3.8, .13, .2).translate(0, y, 5.26), 0x2c2430));
      placer(mergeGeometries(b)!, a);
    }
  }
  return mergeGeometries(pieces)!;
}
