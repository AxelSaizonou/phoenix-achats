import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 22/11 · Portail fournisseur publié (VITE_ESPACE=fournisseur) : le dictionnaire anglais des écrans internes est remplacé
// par un module vide, il n'entre donc jamais dans ce code (C16, vérifié par tests/espaces.build.test.mjs).
const fournisseur = process.env.VITE_ESPACE === 'fournisseur';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: fournisseur ? [{ find: /^\.\/i18n\/en-interne\.ts$/, replacement: fileURLToPath(new URL('./src/i18n/vide.ts', import.meta.url)) }] : [],
  },
  server: {
    port: Number(process.env.VITE_PORT || 5173),
    strictPort: true,
    watch: { usePolling: process.env.USE_POLLING === 'true' },
    proxy: { '/api': { target: process.env.API_PROXY_TARGET || 'http://localhost:3000', changeOrigin: true } },
  },
});
