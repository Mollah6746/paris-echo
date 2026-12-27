import { defineConfig } from 'vite';

/** Adresse publique, avec la barre finale : WhatsApp et Discord exigent une adresse complète pour l'image d'aperçu. */
const adresse = `${(process.env.ADRESSE_SITE || 'https://mollah6746.github.io/paris-echo').replace(/\/+$/, '')}/`;

export default defineConfig(({ command, mode }) => ({
  // Chemins relatifs : le jeu fonctionne à la racine comme dans un sous-dossier
  base: './',
  define: { __ESSAI__: JSON.stringify(command === 'serve' || mode === 'essai') },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, outDir: mode === 'essai' ? 'dist-essai' : 'dist' },
  plugins: [{ name: 'adresse-publique', transformIndexHtml: (html: string) => html.replaceAll('__ADRESSE__', adresse) }],
}));
