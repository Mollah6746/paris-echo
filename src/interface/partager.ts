import { CONFIG } from '../config';
import { nettoyer, versAncre } from '../course/partage';
import type { Jeu } from '../jeu';
import { duree } from './affichage';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;

/** Fenêtre « Partager » : un lien qui contient le temps, à copier ou à envoyer. */
export class FenetrePartage {
  private readonly fenetre = el<HTMLDialogElement>('partage');
  private readonly nom = el<HTMLInputElement>('partage-nom');
  private readonly lien = el<HTMLInputElement>('partage-lien');

  constructor(private readonly jeu: Jeu) {
    this.nom.maxLength = CONFIG.partage.nomMax;
    try { this.nom.value = nettoyer(localStorage.getItem(CONFIG.partage.cleNom) ?? ''); } catch { /* stockage refusé */ }
    this.nom.addEventListener('input', () => { try { localStorage.setItem(CONFIG.partage.cleNom, nettoyer(this.nom.value)); } catch { /* stockage refusé */ } this.actualiser(); });
    this.lien.addEventListener('focus', () => this.lien.select());
    el('partage-copier').addEventListener('click', () => void this.copier());
    el('partage-envoyer').hidden = !navigator.share;
    el('partage-envoyer').addEventListener('click', () => void navigator.share({ title: 'Paris Écho', text: this.texte, url: this.lien.value }).catch(() => { /* envoi annulé */ }));
    el('partage-fermer').addEventListener('click', () => this.fenetre.close());
  }

  private get texte() { const j = this.jeu; return `${duree(j.course.total)} sur ${j.piste.definition.nom}, en ${CONFIG.voitures[j.choix.voiture].nom}. À vous de faire mieux.`; }

  private actualiser() {
    const j = this.jeu;
    this.lien.value = location.origin + location.pathname + versAncre({ circuit: j.piste.definition, voiture: j.choix.voiture, tours: [...j.course.tours], nom: this.nom.value });
    el('partage-etat').textContent = '';
  }

  ouvrir() {
    if (this.jeu.course.phase !== 'fin') return;
    el('partage-texte').textContent = this.texte;
    el('partage-local').hidden = !/^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(location.hostname);
    this.actualiser();
    this.fenetre.showModal();
    el('partage-copier').focus();
  }

  private async copier() {
    let ok = false;
    try { await navigator.clipboard.writeText(this.lien.value); ok = true; } catch {
      // Adresse non sécurisée : ancienne méthode, à partir du champ sélectionné
      this.lien.focus(); this.lien.select();
      try { ok = document.execCommand('copy'); } catch { /* copie refusée */ }
    }
    el('partage-etat').textContent = ok ? 'Lien copié' : 'Copie refusée par le navigateur : copiez le lien ci-dessus.';
  }
}

/** Enregistre un fichier sur l'appareil. */
export function telecharger(contenu: Blob, nom: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(contenu);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
