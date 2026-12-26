import { defineConfig } from 'vite';

// base relative : le jeu fonctionne à la racine comme dans un sous-dossier.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
