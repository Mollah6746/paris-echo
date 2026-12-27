import { Vector3, Vector4 } from 'three';
import { CONFIG } from '../config';
import { borner } from '../coeur/maths';
import type { Jeu } from '../jeu';
import { SOL } from '../monde/commun';
import type { ReglagesPhoto } from '../rendu/rendu';
import { gestes } from './gestes';

const el = (id: string) => document.getElementById(id)!;
const P = CONFIG.photo;
type Curseur = 'champ' | 'roulis' | 'ouverture' | 'file' | 'lumiere';
/** Nom, mini, maxi, valeur de départ, unité. */
const CURSEURS: Record<Curseur, readonly [string, number, number, number, string]> = {
  champ: ['Champ', 14, 90, 42, '°'], roulis: ['Inclinaison', -30, 30, 0, '°'], ouverture: ['Flou du fond', 0, 100, 35, ' %'],
  file: ['Filé', 0, 100, 0, ' %'], lumiere: ['Lumière', 50, 180, 100, ' %'],
};

/** Mode photo : caméra libre autour de la voiture, flou, couleurs, format, et image enregistrée sur l'appareil. */
export class ModePhoto {
  actif = false;
  /** Images encore à dessiner : la scène est figée, on ne redessine que si quelque chose change. */
  private sale = 0;
  private tour = 0;
  private site = 0;
  private distance = 6;
  private cadre = 0;
  private readonly decalage = new Vector3();
  private readonly valeurs = Object.fromEntries(Object.entries(CURSEURS).map(([k, c]) => [k, c[3]])) as Record<Curseur, number>;
  private readonly curseurs = {} as Record<Curseur, { c: HTMLInputElement; o: HTMLOutputElement }>;
  private readonly reglages: ReglagesPhoto = { ouverture: 0, mise: 6, sol: new Vector4(0, 1, 0, 0), lumiere: 1, file: 0, filtre: 0 };
  private retour = () => {};
  private readonly centre = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(private readonly jeu: Jeu) {
    const bouton = (zone: string, texte: string, clic: () => void) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = texte;
      b.addEventListener('click', clic);
      el(zone).append(b);
      return b;
    };
    const groupe = (zone: string, noms: readonly string[], choisir: (i: number) => void) => {
      const l = noms.map((n, i) => bouton(zone, n, () => { l.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); choisir(i); this.changer(); }));
      l.forEach((b, k) => b.setAttribute('aria-pressed', String(!k)));
    };
    for (const [nom, a] of Object.entries(P.angles)) bouton('photo-angles', nom, () => this.cadrer(a));
    for (const [k, [nom, min, max, , unite]] of Object.entries(CURSEURS) as [Curseur, (typeof CURSEURS)[Curseur]][]) {
      const l = document.createElement('label'), c = document.createElement('input'), o = document.createElement('output');
      l.textContent = nom; l.htmlFor = c.id = `photo-${k}`;
      c.type = 'range'; c.min = String(min); c.max = String(max);
      c.addEventListener('input', () => { this.valeurs[k] = Number(c.value); o.textContent = c.value + unite; this.changer(); });
      el('photo-reglages').append(l, c, o);
      this.curseurs[k] = { c, o };
    }
    groupe('photo-filtres', P.filtres, (i) => { this.reglages.filtre = i; });
    groupe('photo-cadres', Object.keys(P.cadres), (i) => { this.cadre = Object.values(P.cadres)[i]; });
    el('photo-prendre').addEventListener('click', () => this.prendre());
    el('photo-fermer').addEventListener('click', () => this.fermer());
    el('photo-cacher').addEventListener('click', () => this.cacherPanneau());
    // Au doigt, un simple appui fait revenir les réglages
    let bouge = 0;
    el('photo').addEventListener('pointerdown', () => { bouge = 0; });
    el('photo').addEventListener('pointermove', (e) => { bouge += Math.abs(e.movementX) + Math.abs(e.movementY); });
    el('photo').addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && bouge < 8 && document.body.classList.contains('sans-panneau')) this.cacherPanneau(); });
    gestes(el('photo'), () => this.actif, (dx, dy, decaler) => {
      if (decaler) {
        // Le décalage suit le doigt, dans le plan de l'image
        const k = this.distance * Math.tan(this.valeurs.champ * Math.PI / 360) * 2 / innerHeight, m = this.jeu.vue.camera.matrixWorld;
        this.decalage.addScaledVector(this.a.setFromMatrixColumn(m, 0), -dx * k).addScaledVector(this.a.setFromMatrixColumn(m, 1), dy * k).clampLength(0, 6);
      } else this.orbiter(dx, dy);
      this.changer();
    }, (k) => { this.distance = borner(this.distance * k, P.distance[0], P.distance[1]); this.changer(); });
    addEventListener('resize', () => this.changer());
  }

  /** Tourne autour de la voiture. */
  orbiter(dx: number, dy: number) { this.tour -= dx * .006; this.site = borner(this.site + dy * .005, -.12, 1.35); this.changer(); }
  private changer() { this.sale = 2; }
  private regler(k: Curseur, v: number) { this.valeurs[k] = v; this.curseurs[k].c.value = String(v); this.curseurs[k].o.textContent = v + CURSEURS[k][4]; }

  private cadrer([tour, site, distance, champ]: readonly [number, number, number, number]) {
    this.tour = tour; this.site = site; this.distance = distance;
    this.decalage.set(0, 0, 0);
    this.regler('champ', champ); this.regler('roulis', 0);
    this.changer();
  }

  /** `retour` : appelé à la fermeture. */
  ouvrir(retour: () => void) {
    if (this.actif) return;
    this.actif = true;
    this.retour = retour;
    for (const k of Object.keys(CURSEURS) as Curseur[]) this.regler(k, this.valeurs[k]);
    this.cadrer(P.angles['Arrière']);
    this.jeu.ouvrirPhoto(this.reglages);
    document.body.classList.add('en-photo');
    document.body.classList.remove('sans-panneau');
    el('photo').hidden = false;
    el('photo-etat').textContent = '';
    el('photo-panneau').scrollTop = 0;
    if (!document.body.classList.contains('tactile')) el('photo-prendre').focus();
  }

  fermer() {
    if (!this.actif) return;
    this.actif = false;
    this.jeu.fermerPhoto();
    document.body.classList.remove('en-photo', 'sans-panneau');
    el('photo').hidden = true;
    this.retour();
  }

  cacherPanneau() { document.body.classList.toggle('sans-panneau'); this.changer(); }

  /** À chaque image de l'écran : ne travaille que si un réglage a bougé. */
  dessiner() {
    if (this.sale-- <= 0) return;
    this.placer();
    this.jeu.mettreAJour(0);
    this.jeu.dessiner(0);
  }

  /** Place la caméra sans jamais traverser le sol, les façades ni le plafond d'un tunnel. */
  private placer() {
    const { jeu, centre } = this, g = jeu.voiture.groupe, c = jeu.vue.camera, p = jeu.piste, V = this.valeurs, R = this.reglages;
    centre.copy(g.position).add(this.decalage);
    centre.y += .62;
    const tour = g.rotation.y + this.tour, ch = Math.cos(this.site), i = Math.floor(jeu.vehicule.repere.distance / p.pas) % p.n;
    let d = this.distance;
    for (let n = 0; n < 24; n++, d *= .93) {
      c.position.set(centre.x + Math.sin(tour) * ch * d, centre.y + Math.sin(this.site) * d, centre.z + Math.cos(tour) * ch * d);
      if (Math.abs(p.reperer(c.position.x, c.position.z, i).ecart) < p.demiLargeur + 1) break;
    }
    const sol = SOL.hauteur(c.position.x, c.position.z);
    c.position.y = Math.max(c.position.y, sol + .22);
    if (p.tunnel(jeu.vehicule.repere.distance) > 0) c.position.y = Math.min(c.position.y, sol + 4.4);
    c.up.set(0, 1, 0);
    c.lookAt(centre);
    c.rotateZ(V.roulis * Math.PI / 180);
    c.fov = V.champ;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    // Mise au point et plan de la route, dans le repère de la caméra
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const v = this.a.copy(g.position).applyMatrix4(c.matrixWorldInverse), mise = -v.z;
    const n = this.b.set(0, 1, 0).transformDirection(g.matrixWorld).transformDirection(c.matrixWorldInverse);
    R.sol.set(n.x, n.y, n.z, n.dot(v));
    R.mise = Math.max(mise, 1);
    R.ouverture = V.ouverture / 100;
    R.file = V.file / 100;
    R.lumiere = V.lumiere / 100;
    const f = this.cadre, l = f ? Math.min(innerWidth, innerHeight * f) : innerWidth, s = el('photo-cadre').style;
    s.width = `${l}px`; s.height = `${f ? l / f : innerHeight}px`;
  }

  prendre() {
    if (!this.actif) return;
    this.placer();
    this.jeu.mettreAJour(0);
    const t = this.jeu.rendu.photographier(this.cadre, P.definition);
    if ((el('photo-signature') as HTMLInputElement).checked) {
      const x = t.getContext('2d')!, h = Math.min(t.width, t.height) * .034, m = h * 1.1;
      x.font = `italic 600 ${h}px ${getComputedStyle(document.body).fontFamily}`;
      x.textBaseline = 'alphabetic'; x.shadowColor = 'rgba(3, 6, 18, .8)'; x.shadowBlur = h * .4;
      x.fillStyle = '#fff'; x.textAlign = 'left';
      x.fillText('Paris Écho', m, t.height - m);
      const l = x.measureText('Paris Écho').width;
      x.font = `500 ${h * .58}px ${getComputedStyle(document.body).fontFamily}`;
      x.fillText(`${CONFIG.voitures[this.jeu.choix.voiture].nom}, ${this.jeu.piste.definition.nom}`, m + l + h * .6, t.height - m);
    }
    const eclair = el('photo-surface');
    eclair.classList.remove('eclair'); void eclair.offsetWidth; eclair.classList.add('eclair');
    this.changer();
    t.toBlob((b) => {
      if (!b) { el('photo-etat').textContent = 'La photo n’a pas pu être créée. Réessayez avec une fenêtre plus petite.'; return; }
      const a = document.createElement('a'), n = new Date(), deux = (v: number) => String(v).padStart(2, '0');
      a.href = URL.createObjectURL(b);
      a.download = `paris-echo-${n.getFullYear()}${deux(n.getMonth() + 1)}${deux(n.getDate())}-${deux(n.getHours())}${deux(n.getMinutes())}${deux(n.getSeconds())}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      el('photo-etat').textContent = `Photo enregistrée : ${t.width} × ${t.height}`;
    }, 'image/png');
  }
}
