import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Develop against the same public entry used to build the npm distribution.
export default defineConfig({ build: { rollupOptions: { input: {
  handbook: fileURLToPath(new URL('./index.html', import.meta.url)),
  guide: fileURLToPath(new URL('./guide.html', import.meta.url)),
} } }, resolve: { alias: {
  'cui-motion': fileURLToPath(new URL('../../release/cui-motion/index.ts', import.meta.url)),
} } });
