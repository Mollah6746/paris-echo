/**
 * Tous les réglages du jeu, au même endroit.
 * Unités : mètres, secondes, radians. Une vitesse de 10 m/s = 36 km/h.
 */
const deg = (d: number) => (d * Math.PI) / 180;

export const CONFIG = {
  simulation: {
    /** Pas fixe : la conduite est identique à 30, 60 ou 144 images par seconde. */
    pas: 1 / 120,
    pasMaxParImage: 12,
  },

  conduite: {
    vitesseMax: 72,
    vitesseMaxNitro: 89,
    acceleration: 21,
    freinage: 40,
    /** Ralentissement quand on lâche tout. */
    freinMoteur: 5,
    vitesseMarcheArriere: 9,

    // Direction (0 à 1 par seconde)
    directionMontee: 6.5,
    directionRetour: 10,

    // Adhérence normale
    rayonBraquageMin: 8,
    rotationMax: 1.7,
    accelLaterale: 23,
    /** Appui aérodynamique : adhérence gagnée avec la vitesse. */
    appui: 0.13,

    // Drift
    drift: {
      vitesseMin: 11,
      directionMin: 0.2,
      /** Angle de la voiture par rapport à sa trajectoire. */
      angleContre: deg(13),
      angleNeutre: deg(27),
      angleBraque: deg(43),
      /** Force avec laquelle la trajectoire s'enroule dans le virage. */
      accelLaterale: 45,
      appui: 0.12,
      partContre: 0.04,
      partNeutre: 0.52,
      partBraque: 1,
      /** Bonus de rotation quand on lâche les gaz. */
      leverDePied: 1.15,
      /** Ressort de l'angle : fréquence = réactivité, amorti < 1 = léger dépassement vivant. */
      frequence: 7.2,
      amorti: 0.72,
      frequenceSortie: 6.2,
      amortiSortie: 0.95,
      /** En sortie, la trajectoire est aspirée vers le nez de la voiture. */
      accroche: 1.9,
      /** Part de vitesse maximale perdue à plein angle. */
      perteVitesse: 0.26,
      /** Contre-braquer aussi longtemps avec le drift enfoncé inverse le drift. */
      delaiInversion: 0.5,
      /** Relance à la sortie. */
      relanceAcceleration: 13,
      relanceParSeconde: 0.4,
      relanceMax: 0.8,
    },

    nitro: {
      depart: 0.4,
      acceleration: 26,
      consommation: 0.3,
      seuilDeclenchement: 0.08,
      gainDrift: 0.19,
    },

    murs: {
      rebond: 0.22,
      frottement: 0.55,
      redressement: 3.2,
      /** Angle maximal laissé par un choc, et force avec laquelle le nez est renvoyé vers la piste. */
      angleMax: deg(50),
      chasse: 0.35,
      /** Durée pendant laquelle on ne peut pas relancer un drift vers le mur touché. */
      delaiDrift: 0.4,
      /** Vitesse d'impact (vers le mur) qui interrompt un drift. */
      chocFort: 13,
    },
    demiLargeur: 0.98,
    demiLongueur: 2.2,
  },

  /** Animation de la carrosserie (purement visuelle). */
  carrosserie: {
    roulis: 0.0024,
    roulisMax: deg(3.6),
    tangage: 0.0021,
    tangageMax: deg(4),
    raideur: 95,
    amorti: 9.5,
    braquageRoues: deg(30),
    patinageArriere: 1.4,
  },

  camera: {
    distance: 5.3,
    distanceVitesse: 1.7,
    distanceNitro: 0.8,
    hauteur: 1.75,
    hauteurVitesse: 0.15,
    champ: 56,
    champVitesse: 20,
    champNitro: 9,
    viseeAvant: 4.5,
    viseeHauteur: 0.95,
    /** 0 = suit la trajectoire, 1 = suit le nez de la voiture. */
    pivotDrift: 0.3,
    decalageDrift: 1.0,
    roulisDrift: deg(2.4),
    suiviRotation: 7.5,
    vibration: 0.022,
    vibrationChoc: 0.2,
  },

  /** Couleurs : nuit bleue, lampadaires ambrés, accents cyan et magenta. */
  palette: {
    nuit: 0x060b1f,
    brume: 0x0d1838,
    ambre: 0xffa04a,
    cyan: 0x19e3ff,
    magenta: 0xff2a9d,
    feuArriere: 0xff1430,
    phare: 0xdcecff,
  },

  voiture: { peinture: 0xb4bfd6, neon: 0x19e3ff },

  ambiance: {
    densiteBrume: 0.0052,
    espacementLampadaires: 26,
    lampadairesReels: 5,
  },

  rendu: {
    exposition: 1.12,
    bloomForce: 0.42,
    bloomRayon: 0.62,
    bloomSeuil: 1.0,
    vignettage: 0.42,
    /** Densité de pixels maximale : au-delà, le coût grimpe sans gain visible. */
    densitePixelsMax: 1.5,
    anticrenelage: 4,
    /** Au-delà de cette durée moyenne d'image (s), la définition baisse, jusqu'à echelleMin. */
    imageMax: 1 / 54,
    echelleMin: 0.6,
  },
} as const;
