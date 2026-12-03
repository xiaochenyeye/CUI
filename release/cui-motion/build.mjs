import { build } from 'vite';
import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('./', import.meta.url));
await build({ root: dir, configFile: false, build: { lib: { entry: `${dir}/index.ts`, formats: ['es'], fileName: () => 'index.js' } } });
await copyFile(`${dir}/public-api.d.ts`, `${dir}/dist/index.d.ts`);
