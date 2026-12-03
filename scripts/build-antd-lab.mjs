import { build } from 'vite';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve } from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const deps=createRequire(join(root,'apps/playground/package.json'));
const pkg=name=>dirname(deps.resolve(`${name}/package.json`));
await build({configFile:false, root:join(root,'integrations/antd-lab'),base:'./', publicDir:false,
  resolve:{alias:[{find:'antd/es/_util/cui-runtime',replacement:join(root,'integrations/antd-docs/runtime.ts')},
    {find:/^antd$/,replacement:join(pkg('antd6'),'es/index.js')},{find:'antd6',replacement:pkg('antd6')},
    {find:'react-dom',replacement:pkg('react-dom')},{find:'react',replacement:pkg('react')}]},
  build:{target:'es2022',outDir:resolve(process.argv[2]??join(root,'.upstream/antd-site/.published'),'cui-lab'),emptyOutDir:false}});
