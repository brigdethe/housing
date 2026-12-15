import { defineConfig } from 'vite';

export default defineConfig({
  // Addresses in the built page are relative, so it works from any folder of a website.
  base: './',
  // Three.js alone is larger than the size Vite warns about.
  build: { chunkSizeWarningLimit: 700 },
});
