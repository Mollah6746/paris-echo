# Paris Écho

Course arcade de nuit dans un Paris trempé par la pluie. Vous courez contre vous-même : chaque tour que vous bouclez revient sur la piste.

**[Jouer dans le navigateur](https://mollah6746.github.io/paris-echo/)** : gratuit, sans compte ni installation, sur ordinateur et sur téléphone.

![Les quais de Seine au cinquième tour, derrière quatre échos lumineux](docs/quais.jpg)

## Les échos

Une course compte cinq tours. Le premier se fait seul. Au deuxième, votre voiture du premier tour réapparaît en lumière rouge et refait exactement ce que vous avez fait : mêmes trajectoires, mêmes drifts, mêmes erreurs. Chaque tour en ajoute une, et vous finissez face à quatre versions de vous-même.

Un écho est un adversaire, mais aussi un outil :

- **Restez derrière** pour profiter de l'aspiration.
- **Frôlez-le** pour regagner de la nitro. Le dépasser de près vous donne un élan, et les frôlements s'enchaînent en série.
- **Ne le percutez pas** : il est solide, et le choc vous coûte de la vitesse.

Bien rouler au premier tour, c'est donc préparer un adversaire plus rapide pour la suite.

## Quatre circuits

| Quais de Seine | Montmartre |
| :---: | :---: |
| ![Quais de Seine](docs/quais.jpg) | ![Montmartre](docs/montmartre.jpg) |
| Ponts, façades haussmanniennes et longues courbes au bord de l'eau | Pavés, pentes et virages serrés |

| Périphérique | Tour Eiffel |
| :---: | :---: |
| ![Périphérique](docs/peripherique.jpg) | ![Tour Eiffel](docs/tour-eiffel.jpg) |
| Tunnels, panneaux lumineux et très haute vitesse | Descente du Trocadéro, deux ponts et passage entre les pieds de la tour, qui prend les couleurs de vos échos |

Vous choisissez aussi parmi trois voitures inventées pour le jeu (la Nocturne équilibrée, la Sillage rapide en ligne droite, la Pavé nerveuse), avec leur peinture, leur finition et la couleur de leurs néons.

Le jeu propose en plus un défi du jour identique pour tous, un lien pour envoyer son temps à un ami qui affrontera vos cinq tours, un replay, un mode photo et des statistiques exportables en CSV.

## Commandes

### Sur ordinateur

| Touche | Action |
| --- | --- |
| <kbd>Z</kbd> <kbd>Q</kbd> <kbd>S</kbd> <kbd>D</kbd> ou flèches | Accélérer, freiner, tourner |
| <kbd>Espace</kbd> | Drifter |
| <kbd>Maj</kbd> | Nitro |
| <kbd>R</kbd> | Replacer la voiture sur la piste |
| <kbd>Échap</kbd> | Pause et réglages |
| <kbd>P</kbd> | Mode photo |
| <kbd>G</kbd> | Garage, depuis l'écran titre |
| <kbd>M</kbd> | Couper ou remettre le son |

### À la manette

Xbox, PlayStation et compatibles, en USB ou en Bluetooth. Appuyez sur un bouton : le jeu la reconnaît, et ses menus s'utilisent aussi à la manette.

| Bouton | Action |
| --- | --- |
| Stick gauche ou croix | Tourner |
| Gâchette droite, gauche | Accélérer, freiner, selon la pression |
| A / Croix | Drifter, valider |
| X / Carré, RB / R1 | Nitro |
| Y / Triangle | Replacer la voiture |
| B / Rond | Revenir, dans les menus |
| LB, RB / L1, R1 | Changer de circuit ou de voiture, dans les menus |
| Menu / Options | Pause |

La sensibilité du stick et les vibrations se règlent dans la pause.

### Sur téléphone

Le jeu se joue en paysage : debout, il se met en pause et attend que vous tourniez le téléphone. La voiture accélère toute seule.

| Geste | Action |
| --- | --- |
| Joystick, pouce gauche | Tourner, plus ou moins fort |
| Boutons de droite | Drift, nitro et frein ; le pouce passe de l'un à l'autre sans se lever |

Dans **Réglages**, ou dans la pause, vous pouvez conduire en inclinant le téléphone comme un volant, et choisir une direction douce, normale ou vive.

Sur iPhone, ajoutez le jeu à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil ») pour jouer sans les barres du navigateur.

## Appareils compatibles

Il faut un navigateur récent avec WebGL 2. La qualité d'image s'ajuste automatiquement à la puissance de l'appareil ; elle se règle aussi dans la pause, avec une option qui réduit les flashs, les tremblements et le flou.

Records, réglages et statistiques restent dans votre navigateur. Le jeu n'envoie aucune donnée. Dans un lien de partage, le temps se trouve après le `#` de l'adresse, une partie que le navigateur ne transmet pas au serveur.

## Technologies

- **Three.js** (WebGL 2) pour l'image : route mouillée, reflets, brume, halo des lumières et flou de vitesse
- **TypeScript** et **Vite**
- **Web Audio** pour le son : moteur, pluie et musique sont calculés en direct, sans fichier audio
- **Vitest** pour les tests, **Puppeteer** pour les essais dans Chrome

Voitures, immeubles, textures et musique sont créés par le code du projet. Les noms des voitures et des enseignes sont inventés.

## Installation

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
git clone https://github.com/Mollah6746/paris-echo.git
cd paris-echo
npm install
npm run dev
```

Ouvrez ensuite l'adresse affichée dans le terminal.

| Commande | Effet |
| --- | --- |
| `npm run dev` | Lance le jeu en développement |
| `npm test` | Lance les tests |
| `npm run build` | Prépare la version en ligne dans `dist` |
| `npm run livraison` | Essaie cette version dans un sous-dossier, comme sur GitHub Pages (Chrome requis) |

## Organisation du code

```text
index.html          Écran de chargement et interface
src/
  entree.ts         Vérifie l'appareil, puis charge le jeu
  main.ts, jeu.ts   Boucle de jeu et enchaînement des écrans
  config.ts         Tous les réglages, dans un seul fichier
  conduite/         Physique de la voiture
  course/           Tours, chrono, échos, records, défi, partage, statistiques
  voiture/          Modèles, matériaux et apparence des échos
  monde/            Tracés et décors des quatre circuits, garage
  rendu/            Caméra, qualité d'image, textures
  effets/           Pluie, fumée, étincelles, nitro
  cinema/           Introduction et replay
  son/              Moteur, ambiance et musique
  interface/        Menus, clavier, commandes au doigt, mode photo
tests/              Tests automatiques
outils/             Essais dans Chrome, mesures et captures
public/             Image d'aperçu, icône et licence de Three.js
```

Pour changer la conduite, les couleurs ou la difficulté, commencez par `src/config.ts`.

## Mise en ligne

Chaque envoi sur la branche `main` lance les tests, prépare le jeu et le publie sur GitHub Pages. À faire une seule fois : dans les réglages du dépôt, ouvrir **Pages** et choisir **GitHub Actions** comme source.
