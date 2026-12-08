import { build, transformWithEsbuild } from 'vite';
import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('./', import.meta.url));
await build({
  root: dir,
  configFile: false,
  build: {
    sourcemap: false,
    lib: { entry: `${dir}/index.ts`, formats: ['es'], fileName: () => 'index.js' },
    rollupOptions: {
      plugins: [{
        name: 'compact-public-bundle',
        async renderChunk(code, chunk) {
          const result = await transformWithEsbuild(code, chunk.fileName, {
            loader: 'js', format: 'esm', target: 'es2020', minify: true, sourcemap: false,
            legalComments: 'inline',
          });
          return { code: result.code, map: null };
        },
      }],
    },
  },
});
await copyFile(`${dir}/public-api.d.ts`, `${dir}/dist/index.d.ts`);
