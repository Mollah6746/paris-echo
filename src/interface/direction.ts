import type { Sensibilite } from '../coeur/direction';
import { iPhone, installe } from '../coeur/appareil';
import type { Acces } from './inclinaison';
import type { Mode, Tactile } from './tactile';

const el = (id: string) => document.getElementById(id)!;
const CLE_AJOUT = 'paris-echo:ecran-accueil';
const REPONSES: Record<Exclude<Acces, 'pret'>, string> = {
  refus: 'L’accès au capteur a été refusé : vous gardez le joystick. Pour changer d’avis, fermez complètement le navigateur, rouvrez le jeu et touchez « Autoriser ».',
  absent: 'Ce téléphone ne donne pas son inclinaison au navigateur : vous gardez le joystick.',
  adresse: 'L’inclinaison ne marche que sur une adresse sécurisée, en https : vous gardez le joystick.',
};

/** Réglages de la conduite au doigt, les mêmes avant la course et dans la pause ; et conseil pour l'écran d'accueil de l'iPhone. */
export class ReglagesDirection {
  private readonly fenetre = el('reglages') as HTMLDialogElement;
  private delai = 0;

  constructor(private readonly tactile: Tactile) {
    const modele = el('modele-direction') as HTMLTemplateElement;
    for (const b of document.querySelectorAll('.direction')) {
      b.append(modele.content.cloneNode(true));
      b.addEventListener('click', (e) => {
        const d = (e.target as HTMLElement).closest('button')?.dataset;
        if (d?.mode) void this.changer(d.mode as Mode);
        else if (d?.sensibilite) { tactile.regler({ sensibilite: d.sensibilite as Sensibilite }); this.montrer(); }
        else if (d && 'recentrer' in d) { tactile.capteur.recentrer(); this.montrer('C’est noté : cette position est « tout droit ».'); }
      });
    }
    el('ouvrir-reglages').addEventListener('click', () => { this.montrer(); this.fenetre.showModal(); });
    el('reglages-fermer').addEventListener('click', () => this.fenetre.close());
    this.montrer();

    const seul = !iPhone() || installe();
    let vu = false;
    try { vu = localStorage.getItem(CLE_AJOUT) === 'vu'; } catch { /* stockage refusé */ }
    el('ajouter').hidden = seul || vu;
    el('ajouter-reglages').hidden = seul;
    el('ajouter-fermer').addEventListener('click', () => { el('ajouter').hidden = true; try { localStorage.setItem(CLE_AJOUT, 'vu'); } catch { /* stockage refusé */ } });
  }

  /** Appelée pendant un appui, sans attente avant elle : l'iPhone l'exige pour demander l'autorisation. */
  async changer(mode: Mode) {
    const acces = await this.tactile.choisir(mode);
    this.montrer(acces === 'pret' ? '' : REPONSES[acces]);
  }

  private montrer(texte = '') {
    const { mode, sensibilite } = this.tactile;
    for (const b of document.querySelectorAll<HTMLButtonElement>('.direction button')) {
      if (b.dataset.mode) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      if (b.dataset.sensibilite) b.setAttribute('aria-pressed', String(b.dataset.sensibilite === sensibilite));
      if ('recentrer' in b.dataset) b.hidden = mode !== 'incliner';
    }
    const aide = mode === 'incliner' ? 'Inclinez le téléphone comme un volant. Le centre se règle pendant le décompte.' : 'Posez le pouce gauche, puis glissez vers la gauche ou la droite.';
    for (const p of document.querySelectorAll('.direction p')) p.textContent = texte || aide;
    // Refus au moment de courir : aucun menu n'est ouvert, on le dit par-dessus le jeu
    const avis = el('avis');
    clearTimeout(this.delai);
    avis.hidden = !texte || this.fenetre.open || !el('pause').hidden;
    if (!avis.hidden) { avis.textContent = texte; this.delai = window.setTimeout(() => { avis.hidden = true; }, 7000); }
  }
}
