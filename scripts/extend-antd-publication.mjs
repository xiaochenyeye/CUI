// Extend the official 6.7.2 publication's existing Dumi demo registry for local preview.
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import ts from 'typescript';
const site = resolve(process.argv[2] || '.upstream/antd-site');
const dist = join(site, '.published');
const demo = await readFile(join(site, 'components/modal/demo/cui-shared.tsx'), 'utf8');
const source = demo.replace(/^import .*?;\r?\n/gm, '').replace('export default App;', 'return App;');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
await writeFile(join(dist, 'cui-official-demo.js'), `import {createParticleTransition,defaultRecipe,resolveRecipe,serializeRecipe} from './cui-runtime.js';\nexport function createDemo(React, {Button,Modal}) {\nconst {useRef,useLayoutEffect,useState}=React;\n${js}\n}`);
await copyFile(join(site,'components/_util/cui-runtime/index.js'),join(dist,'cui-runtime.js'));
const id = 'modal-demo-cui-shared';
const configs = [
  ['_0ofuujjfhrg_z.5bce8686.async.js','components_modal_index_zh-CN_md_0kulmx-e3k5xz.60515fad.async.js','CUI 共享表面','点击按钮，体验展开与收回。'],
  ['_17eh3fygg3ljk.f71c69ab.async.js',null,'CUI shared surface','Expand the dialog from its trigger button.'],
];
for (const [registry, explicitPage, title, description] of configs) {
  const path = join(dist,registry);
  const original = await readFile(path,'utf8');
  {
    const start = original.indexOf('"modal-demo-basic":');
    const end = original.indexOf(',"modal-demo-async":',start);
    if(start < 0 || end < 0) throw Error('Unexpected upstream demo map');
    const old = original.indexOf(`,"${id}":`, start);
    const basicEnd = old >= 0 && old < end ? old : end;
    const item = original.slice(start,basicEnd);
    const [,react,antd] = item.match(/context:\{react:(\w+),antd:(\w+)\}/);
    const extra = item.replaceAll('modal-demo-basic',id)
      .replace(/lazy\(\(\)=>e\.A\(\d+\)\)/,`lazy(()=>import('/cui-official-demo.js').then(m=>({default:m.createDemo(${react}.default,${antd})})))`)
      .replace(/value:e\.r\(\d+\)\.default/,()=>`value:${JSON.stringify(demo)}`)
      .replace(/title:"[^"]*",description:"[^"]*"/,()=>`title:${JSON.stringify(title)},description:${JSON.stringify(description)}`);
    await writeFile(path,original.slice(0,basicEnd)+','+extra+original.slice(end));
  }
  const candidates = explicitPage ? [explicitPage] : (await readdir(dist)).filter(n=>n.startsWith('components_modal_index_en-US_md_'));
  for(const file of candidates){
    const target=join(dist,file), body=await readFile(target,'utf8');
    const start=body.indexOf('{demo:{id:"modal-demo-basic"');
    if(start<0) continue;
    const end=body.indexOf(',{demo:{id:"modal-demo-async"',start);
    if(end<0)throw Error('Unexpected upstream demo grid');
    const meta=body.slice(start,end).split('previewerProps:')[0].replace('modal-demo-basic',id);
    const item=meta+'previewerProps:'+JSON.stringify({title,pkgDependencyList:{react:'19.3.1',antd:'6.7.2'},filename:'components/modal/demo/cui-shared.tsx',jsx:demo,description:`<p>${description}</p>`})+'}';
    // The published HTML was pre-rendered by upstream. Append our item after hydration.
    const at = body.indexOf(`,{demo:{id:"${id}"`,start);
    const hydrated = body.indexOf(',...c.useSyncExternalStore(', start);
    const baseEnd = hydrated >= 0 && hydrated < end ? hydrated : at < 0 ? end : at;
    await writeFile(target,body.slice(0,baseEnd)+',...c.useSyncExternalStore(()=>()=>{},()=>true,()=>false)?['+item+']:[]'+body.slice(end));
  }
}
