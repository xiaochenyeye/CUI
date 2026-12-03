import { sourceSidebar } from './cui-sidebar.mjs';
// Register one demo in the upstream documentation. Run after fetching the v6.7.2 source tree.
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(process.argv[2] || join(root, '.upstream/antd-site'));
const pkg = JSON.parse(await readFile(join(site, 'package.json'), 'utf8'));
if (pkg.name !== 'antd' || pkg.version !== '6.7.2') throw new Error('Expected Ant Design 6.7.2 source tree');
await sourceSidebar(site);
const examples = [
  { component: 'popover', name: 'cui-genie', after: 'basic', titles: ['CUI 神奇气泡', 'CUI Genie popover'] },
  { component: 'collapse', name: 'cui-crt', after: 'basic', titles: ['CUI 电视开机', 'CUI CRT power-on'] },
  { component: 'modal', name: 'cui-shared', after: 'basic', titles: ['CUI 共享表面', 'CUI shared surface'] },
  { component: 'drawer', name: 'cui-edge', after: 'basic-right', titles: ['CUI 神奇效果', 'CUI Genie'] },
];
const publicDir = join(site, 'public');
await mkdir(publicDir, { recursive: true });
for (const file of ['component-navigation.js', 'glass-surface.js', 'ink-navigation.js','meteor-art.js','meteor-guard.js']) {
  await copyFile(join(root, 'integrations/antd-docs', file), join(publicDir, file));
}
const configPath = join(site, '.dumirc.ts');
const config = await readFile(configPath, 'utf8');
if (!config.includes('/component-navigation.js')) {
  if (!config.includes('  scripts: [')) throw new Error('Missing official Dumi scripts entry');
  await writeFile(configPath, config.replace('  scripts: [', "  scripts: [\n    { type: 'module', src: '/component-navigation.js' },"));
}
const updatedConfig = await readFile(configPath,'utf8');
if (!updatedConfig.includes('/meteor-guard.js')) await writeFile(configPath,updatedConfig.replace('  headScripts: [', "  headScripts: [\n    { src: '/meteor-guard.js' },"));
const runtime = join(site, 'components/_util/cui-runtime');
await mkdir(runtime, { recursive: true });
await build({ root, configFile: false, publicDir: false, build: { target: 'es2022', outDir: runtime, emptyOutDir: false,
  lib: { entry: join(root, 'integrations/antd-docs/runtime.ts'), formats: ['es'], fileName: () => 'index.js' },
  rollupOptions: { output: { inlineDynamicImports: true } }, reportCompressedSize: false } });
// Declarations use the same source types as the bundled implementation.
await writeFile(join(runtime, 'index.d.ts'), `export * from '${join(root, 'integrations/antd-docs/runtime').replaceAll('\\\\','/')}';\n`);
for (const { component, name, after, titles } of examples) {
  const directory = join(site, 'components', component);
  for (const ext of ['tsx', 'md']) {
    const file = name + '.' + ext;
    await copyFile(join(root, 'integrations/antd-docs', file), join(directory, 'demo', file));
  }
  for (const [index, locale] of ['zh-CN', 'en-US'].entries()) {
    const path = join(directory, 'index.' + locale + '.md');
    const source = await readFile(path, 'utf8');
    const entry = '<code src="./demo/' + name + '.tsx">';
    if (source.includes(entry)) {
      await writeFile(path, source.split('\n').map(line => line.startsWith(entry) ? entry + titles[index] + '</code>' : line).join('\n'));
      continue;
    }
    const lines = source.split('\n');
    const anchor = lines.findIndex(line => line.startsWith('<code src="./demo/' + after + '.tsx">'));
    if (anchor < 0) throw new Error('Missing official demo in ' + path);
    lines.splice(anchor + 1, 0, '<code src="./demo/' + name + '.tsx">' + titles[index] + '</code>');
    await writeFile(path, lines.join('\n'));
  }
}
