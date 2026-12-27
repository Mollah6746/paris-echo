/**
 * Tous les réglages du jeu, au même endroit.
 * Unités : mètres, secondes, radians. Une vitesse de 10 m/s = 36 km/h.
 */
export type Qualite = 'eco' | 'basse' | 'moyenne' | 'haute';
export type CleVoiture = 'nocturne' | 'sillage' | 'pave';
/** Caractère d'une voiture : multiplie les réglages de `conduite` (1 = Nocturne). */
export interface Profil { vitesse: number; acceleration: number; adherence: number; drift: number; nitro: number }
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
    /** Part de la pesanteur ressentie dans les pentes. */
    pente: 0.55,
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

  course: {
    tours: 5,
    /** Départ lancé : on démarre avant la ligne, le chrono part en la franchissant. Tous les tours sont donc comparables. */
    elan: 150,
    cle: 'paris-echo',
  },

  echos: {
    /** Un écho par tour bouclé, dans cet ordre. */
    couleurs: [0xff1a1a, 0xff2a9d, 0xffa02e, 0x3dff7a],
    noms: ['rouge', 'magenta', 'ambre', 'vert'],
    /** À sa naissance, l'écho jaillit devant la voiture : avances possibles, en secondes (la première place libre est prise). */
    avances: [1, 1.7, 2.4, 3.1],
    /** Durée du jaillissement : une base, plus une part de l'avance à prendre. */
    dureeJaillissement: 0.6,
    jaillissementParAvance: 0.6,
    placeLibre: 28,
    /** Durée pendant laquelle il glisse de la voiture vers sa trajectoire exacte. */
    raccord: 0.9,
    /** Aucun contact possible juste après la ligne, après un choc ou après un replacement. */
    graceLigne: 2,
    graceChoc: 2.2,
    /** Après un choc, aucun autre écho ne peut en causer un pendant ce temps : un seul choc par contact. */
    pauseChoc: 1.3,
    /** Un écho traversé redevient solide quand il est dégagé d'autant de mètres. */
    degagement: 1.2,
    /** Les carrosseries peuvent se chevaucher d'autant (m) avant de se toucher : la collision est plus petite que la voiture visible. */
    tolerance: 0.44,
    vitesseMinContact: 5,
    /** Prévenir : écho qui remonte (`distance`, m), ou écho devant que l'on va percuter dans moins de `devant` secondes. */
    alerte: { distance: 75, proche: 14, devant: 1.7, largeur: 2.3 },

    /** `coin` : largeur commune (m) sous laquelle accrocher un coin, à moins de `relativeCoin` m/s d'écart, ne fait que frotter. */
    choc: { coin: 1, relativeCoin: 12, perteMin: 5, partRelative: 0.32, perteMax: 20, deviation: 0.05 },
    /** Contact léger de côté : les carrosseries glissent l'une contre l'autre. `frottement` en m/s perdus par seconde. */
    glissement: { choc: 0.8, frottement: 5, vitesseLaterale: 8, deviation: 0.012, dureeMax: 0.9 },
    /**
     * Croiser un écho à moins de `ecartMax` mètres, sur `longueur` mètres devant ou derrière, ou rester flanc contre flanc pendant `tenue` secondes.
     * `gains` : nitro gagnée au 1er, 2e, 3e, puis à partir du 4e frôlement d'affilée.
     */
    frolement: { ecartMax: 2.8, longueur: 4.2, tenue: 0.18, gains: [0.15, 0.21, 0.28, 0.36], dureeSerie: 8, delai: 1.2, ralenti: 0.34, dureeRalenti: 0.34 },
    /** Pleine force au contact, `forceLoin` en limite de portée. `nitro` : recharge par seconde dans le sillage. */
    aspiration: { min: 3.2, max: 52, forceLoin: 0.4, largeur: 1.6, ouverture: 0.03, vitesseMin: 20, montee: 1.1, descente: 0.9, vitesse: 0.13, acceleration: 11, nitro: 0, elan: 0, charge: 1 },
    /** `elan` : doubler un écho après être resté `charge` secondes dans son sillage garde l’aspiration pleine pendant ce temps (s). */
    /** Voie rapide : sillage long et puissant, qui dure assez après le déboîtement pour finir de doubler. */
    aspirationRapide: { min: 3.2, max: 110, forceLoin: 0.55, largeur: 1.9, ouverture: 0.022, vitesseMin: 20, montee: 0.8, descente: 2.6, vitesse: 0.25, acceleration: 20, nitro: 0.3, elan: 6, charge: 1 },
  },

  son: {
    depart: { musique: 0.65, effets: 0.75, coupe: false },
    cle: 'paris-echo:son',
    /** Vitesse atteinte au bout de chaque rapport (m/s) : le régime du moteur retombe à chaque passage. */
    rapports: [14, 26, 38, 50, 62, 100],
  },

  cinema: {
    /** Durée de l'arrivée au ralenti (s), et vitesse du temps pendant ce plan. */
    arrivee: 2.6,
    ralentiArrivee: 0.2,
    /** Secondes entre deux chiffres du compte à rebours. */
    decompte: 0.8,
    /** Même chose quand la course reprend, téléphone remis en paysage. */
    reprise: 0.6,
    /** Retour de la caméra derrière la voiture après l'introduction. */
    fondu: 0.9,
    /** Durée d'un plan du replay, et vitesse du temps sur un frôlement ou un choc. */
    plan: 3.8,
    ralentiReplay: 0.35,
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
    /** Voie rapide : plus près du sol, champ plus ouvert et flou de bord plus marqué. */
    rapide: { champ: 5, hauteur: -0.22, flou: 1.4 },
  },

  /** Circuit de la tour. */
  tour: {
    /** Champ élargi : la tour reste plus longtemps dans l'image. */
    camera: { champ: 5, hauteur: 0 },
    /** Distance où les fers en volume remplacent la version simplifiée (m, multipliée par le détail de la qualité). */
    distanceDetail: 230,
    /** Montée d'une onde, en secondes ; plus lente et plus douce avec l'option de confort. */
    onde: { duree: 2.6, dureeCalme: 6 },
    /** Part des couleurs d'échos dans l'éclairage, selon leur nombre. */
    partEchos: [0, 0.22, 0.36, 0.5, 0.95],
    artifice: { bouquets: 12, intervalle: 0.75 },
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

  /** Départ : voiture, puis peinture, finition et néons de chacune. */
  voitureDepart: 'nocturne',
  voitures: {
    nocturne: { nom: 'Nocturne', resume: 'Équilibrée, à l’aise partout.', profil: { vitesse: 1, acceleration: 1, adherence: 1, drift: 1, nitro: 1 }, tenue: { peinture: 'argent', finition: 'brillant', neon: 'cyan' } },
    sillage: { nom: 'Sillage', resume: 'Longue et basse, imbattable en ligne droite.', profil: { vitesse: 1.025, acceleration: 0.94, adherence: 0.95, drift: 0.96, nitro: 0.9 }, tenue: { peinture: 'nuit', finition: 'nacre', neon: 'violet' } },
    pave: { nom: 'Pavé', resume: 'Courte et nerveuse, faite pour glisser.', profil: { vitesse: 0.98, acceleration: 1.1, adherence: 1.05, drift: 1.05, nitro: 1.2 }, tenue: { peinture: 'safran', finition: 'brillant', neon: 'blanc' } },
  },
  /** `metal` : part métallique ; les teintes claires et mates en ont moins. */
  peintures: {
    argent: { nom: 'Argent', couleur: 0xb4bfd6, metal: 0.72 },
    craie: { nom: 'Craie', couleur: 0xe9e4d8, metal: 0.2 },
    encre: { nom: 'Encre', couleur: 0x0c0f18, metal: 0.6 },
    nuit: { nom: 'Bleu nuit', couleur: 0x16399e, metal: 0.72 },
    lagon: { nom: 'Lagon', couleur: 0x0f8f98, metal: 0.72 },
    grenat: { nom: 'Grenat', couleur: 0x9c1230, metal: 0.72 },
    safran: { nom: 'Safran', couleur: 0xe08a12, metal: 0.55 },
    prune: { nom: 'Prune', couleur: 0x5a2596, metal: 0.72 },
  },
  finitions: {
    brillant: { nom: 'Brillant', vernis: 1, grain: 0.3, nacre: 0 },
    satin: { nom: 'Satiné', vernis: 0.12, grain: 0.46, nacre: 0 },
    /** Les bords fuyants virent vers une autre teinte. */
    nacre: { nom: 'Nacré', vernis: 1, grain: 0.3, nacre: 0.85 },
  },
  /** Néons sous la caisse. Les couleurs des échos en sont absentes, pour ne jamais les confondre. `texte` : version lisible pour l'affichage. */
  neons: {
    cyan: { nom: 'Cyan', couleur: 0x19e3ff, texte: 0x19e3ff },
    azur: { nom: 'Azur', couleur: 0x2a5cff, texte: 0x8aa6ff },
    violet: { nom: 'Violet', couleur: 0x7a35ff, texte: 0xb79aff },
    blanc: { nom: 'Blanc', couleur: 0xcfe0ff, texte: 0xe6efff },
    citron: { nom: 'Citron', couleur: 0xdcff2a, texte: 0xdcff2a },
  },
  cleGarage: 'paris-echo:garage',

  /** `driftMin` : durée (s) à partir de laquelle un drift est compté. */
  statistiques: { cle: 'paris-echo:courses', coursesGardees: 200, driftMin: 0.5 },
  partage: { cleNom: 'paris-echo:nom', nomMax: 16 },
  /** Défi du jour : trois paliers (bronze, argent, or), par clé de circuit quand ils en dépendent. */
  defi: {
    cle: 'paris-echo:defi',
    joursGardes: 400,
    /** Paliers des défis d'avant les frôlements plus faciles, jusqu'à ce jour compris. */
    anciens: { dernierJour: '2026-12-27', frolements: [3, 6, 10] },
    objectifs: {
      temps: { titre: 'Course à finir en moins de', paliers: { 'Piste d’essai': [165, 150, 140], montmartre: [170, 153, 142], peripherique: [235, 214, 201], 'tour-eiffel': [225, 206, 193] } },
      tour: { titre: 'Un tour en moins de', paliers: { 'Piste d’essai': [31, 28.6, 27.4], montmartre: [31.5, 29.2, 27.8], peripherique: [44, 40.5, 38.5], 'tour-eiffel': [43, 40, 38.2] } },
      frolements: { titre: 'Frôlements à réussir', paliers: { 'Piste d’essai': [4, 8, 12], montmartre: [4, 8, 12], peripherique: [6, 11, 15], 'tour-eiffel': [5, 10, 16] } },
      serie: { titre: 'Frôlements à enchaîner', paliers: [2, 3, 4] },
      drift: { titre: 'Temps à passer en drift', paliers: { 'Piste d’essai': [40, 55, 70], montmartre: [55, 72, 90], peripherique: [16, 24, 34], 'tour-eiffel': [22, 31, 40] } },
    },
  },

  tactile: {
    cle: 'paris-echo:direction',
    /** Glissement du pouce (px) pour braquer à fond ; au-delà de `debord` fois cette course, le joystick suit le pouce. */
    course: 50,
    debord: 1.3,
    /** Part du geste sans effet, autour du centre. */
    zoneMorte: 0.08,
    /** Douceur au centre (1 : linéaire), à l'arrêt, puis à la vitesse maximale. En drift : plus direct, et plus fort. */
    douceur: 1.25,
    douceurVitesse: 2,
    douceurDrift: 1,
    forceDrift: 1.25,
    /** Force du geste selon la sensibilité choisie. */
    sensibilites: { douce: 0.75, normale: 1, vive: 1.4 },
    /** Durée du retour au centre quand on lâche (s). */
    retour: 0.18,
    /** Mode « Incliner » : degrés pour braquer à fond, lissage (s), décalage maximal du centre (degrés), attente du capteur (ms). */
    inclinaison: { course: 26, lissage: 0.06, neutreMax: 30, attente: 1200 },
  },

  manette: {
    cle: 'paris-echo:manette',
    /** Part du stick, puis des gâchettes, sans effet. `butee` : les sticks usés n'atteignent pas toujours le bord. */
    zoneMorte: 0.14,
    zoneGachette: 0.06,
    butee: 0.94,
    /** Douceur au centre selon la sensibilité (1 : linéaire), et part ajoutée à la vitesse maximale. */
    sensibilites: { douce: 1.9, normale: 1.35, vive: 0.95 },
    douceurVitesse: 0.5,
    vibrations: { non: 0, légères: 0.45, fortes: 1 },
    /** Menus, direction tenue : attente, puis cadence (ms). `tourner` : vitesse du stick droit. */
    repetition: [380, 130],
    tourner: 620,
  },

  ambiance: {
    densiteBrume: 0.0052,
    espacementLampadaires: 26,
    /** Lampadaires dont le reflet détaillé est calculé sur la route. */
    lampesReflechies: 5,
    pluie: 0.9,
  },

  /** densiteTelephone : pixels calculés par point sur un petit écran tactile, où un point est bien plus fin. */
  /** echelleMin : plancher de définition ; en dessous, on perd des images plutôt que de la netteté. */
  qualites: {
    /** Pour un PC sur batterie : au plus 40 % du coût de la qualité moyenne (node outils/eco.mjs). Néons, route brillante et échos intacts. */
    eco: { densitePixelsMax: 0.56, densiteTelephone: 1, anticrenelage: 0, echelleMin: 0.8, flou: false, refletVoiture: false, pluie: 180, portee: 0.6, detail: 0.35, lampes: 2 },
    basse: { densitePixelsMax: 0.85, densiteTelephone: 1.35, anticrenelage: 0, echelleMin: 0.7, flou: false, refletVoiture: false, pluie: 350, portee: 0.8, detail: 0.55, lampes: 5 },
    moyenne: { densitePixelsMax: 1, densiteTelephone: 1.7, anticrenelage: 4, echelleMin: 0.8, flou: true, refletVoiture: true, pluie: 900, portee: 1, detail: 1, lampes: 5 },
    haute: { densitePixelsMax: 1.5, densiteTelephone: 2.2, anticrenelage: 4, echelleMin: 0.8, flou: true, refletVoiture: true, pluie: 1600, portee: 1.2, detail: 1.6, lampes: 5 },
  },

  photo: {
    /** Plus grand côté de l'image enregistrée, en pixels. */
    definition: 3840,
    filtres: ['Naturel', 'Noir et blanc', 'Argentique', 'Ambre', 'Néon'],
    /** Proportions ; 0 : celles de l'écran. */
    cadres: { 'Écran': 0, 'Cinéma': 2.35, '16:9': 16 / 9, 'Carré': 1, 'Portrait': 4 / 5 },
    /** Angles prêts à l'emploi, autour de la voiture (0 : face au nez) : tour et hauteur (radians), distance (m), champ (degrés). */
    angles: {
      'Arrière': [deg(146), deg(7), 6.4, 42], 'Avant': [deg(34), deg(6), 6.2, 40], 'Profil': [deg(92), deg(4), 7.4, 36],
      'Ras du sol': [deg(160), deg(0.5), 4.4, 58], 'Plongée': [deg(152), deg(34), 11, 46],
    },
    distance: [2.8, 16],
  },

  rendu: {
    exposition: 1.12,
    bloomForce: 0.16,
    bloomRayon: 0.9,
    bloomSeuil: 1.0,
    vignettage: 0.42,
    flouVitesse: 0.055,
    /** Durée GPU (ms) au-delà de laquelle la définition baisse, et en deçà de laquelle elle remonte. */
    gpuMax: 14.8,
    gpuConfort: 11.5,
    /** Qualité automatique : sous `ipsMin` pendant `delaiBaisse` secondes, on descend d’un cran (moyenne, basse, éco) ; sous `ipsEco`, droit en éco. */
    ipsMin: 45,
    ipsEco: 32,
    /** Écran-titre sans aucun geste : au bout de ce délai (s), le jeu se met au ralenti pour laisser la machine tranquille. */
    delaiRepos: 40,
    delaiBaisse: 2,
    /** Retour en qualité moyenne si la carte graphique est restée très à l'aise pendant ce temps (s). */
    gpuLibre: 5.2,
    delaiHausse: 20,
    /** Repli sans mesure GPU : durée moyenne d'image (s). */
    imageMax: 1 / 54,
  },
} as const;
