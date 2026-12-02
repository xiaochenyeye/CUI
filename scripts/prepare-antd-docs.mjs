// Register one demo in the upstream documentation. Run after fetching the v6.7.2 source tree.
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(process.argv[2] || join(root, '.upstream/antd-site'));
const pkg = JSON.parse(await readFile(join(site, 'package.json'), 'utf8'));
if (pkg.name !== 'antd' || pkg.version !== '6.7.2') throw new Error('Expected Ant Design 6.7.2 source tree');
const modal = join(site, 'components/modal');
const demo = join(modal, 'demo');
const runtime = join(site, 'components/_util/cui-runtime');
await mkdir(runtime, { recursive: true });
await build({ root, configFile: false, publicDir: false, build: { target: 'es2022', outDir: runtime, emptyOutDir: false,
  lib: { entry: join(root, 'packages/antd/src/surface.ts'), formats: ['es'], fileName: () => 'index.js' },
  rollupOptions: { output: { inlineDynamicImports: true } }, reportCompressedSize: false } });
await writeFile(join(runtime, 'index.d.ts'), `export declare function createModalSurface(): Promise<{attach(wrapper: HTMLElement): void; animate(from: DOMRectReadOnly, to: DOMRectReadOnly, opening: boolean, done: () => void): void; destroy(): void}>;\n`);
for (const file of ['cui-shared.tsx','cui-shared.md']) await copyFile(join(root, 'integrations/antd-docs', file), join(demo, file));
for (const [locale, title] of [['zh-CN','CUI 共享表面'], ['en-US','CUI shared surface']]) {
  const path = join(modal, `index.${locale}.md`);
  const source = await readFile(path,'utf8');
  if (source.includes('./demo/cui-shared.tsx')) continue;
  const anchor = /<code src="\.\/demo\/basic\.tsx">[^<]*<\/code>/;
  if (!anchor.test(source)) throw new Error(`Missing basic demo in ${path}`);
  await writeFile(path,source.replace(anchor, match => `${match}\n<code src="./demo/cui-shared.tsx">${title}</code>`));
}
