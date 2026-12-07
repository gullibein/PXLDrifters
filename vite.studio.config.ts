// The studio: one more page in one file (dist/studio.html), built after the game and beside it.
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2020', emptyOutDir: false, rollupOptions: { input: 'studio.html' } },
});
