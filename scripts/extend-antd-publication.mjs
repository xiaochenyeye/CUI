// Extend the official 6.7.2 publication's existing Dumi demo registry for local preview.
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import ts from 'typescript';
const site = resolve(process.argv[2] || '.upstream/antd-site');
const dist = join(site, '.published');
for (const script of ['component-navigation.js', 'glass-surface.js']) {
  await copyFile(new URL('../integrations/antd-docs/' + script, import.meta.url), join(dist, script));
}
// All routes share the upstream entry, including SPA visits starting outside /components/.
const entry = join(dist, 'umi.b9bbe229.js');
const bootstrap = "\n;void import('/component-navigation.js').catch(()=>{});\n";
const shell = await readFile(entry, 'utf8');
if (!shell.includes(bootstrap)) await writeFile(entry, shell + bootstrap);
await copyFile(join(site,'components/_util/cui-runtime/index.js'),join(dist,'cui-runtime.js'));
for (const component of ['modal','drawer']) {
const drawer = component === 'drawer';
const name = drawer ? 'cui-edge' : 'cui-shared';
const demo = await readFile(join(site, 'components', component, 'demo', name+'.tsx'), 'utf8');
const source = demo.replace(/^import .*?;\r?\n/gm, '').replace('export default App;', 'return App;');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
const bundle = drawer ? 'cui-drawer-demo.js' : 'cui-official-demo.js';
await writeFile(join(dist,bundle), `import {playDrawerReveal,createParticleTransition,playParticleOpacity,defaultRecipe,resolveRecipe,serializeRecipe} from './cui-runtime.js';\nexport function createDemo(React, {Button,Modal,Drawer}) {\nconst {useRef,useLayoutEffect,useState}=React;\n${js}\n}`);
const id = drawer ? 'components-drawer-demo-cui-edge' : 'modal-demo-cui-shared';
const basic = drawer ? 'components-drawer-demo-basic-right' : 'modal-demo-basic';
const following = drawer ? 'components-drawer-demo-placement' : 'modal-demo-async';
const configs = drawer ? [
  ['_0d-l053xtj0lr.0ca78008.async.js','components_drawer_index_zh-CN_md_18-ai3mka8lbg.6840ef34.async.js','CUI 神奇效果','从触发按钮拉出抽屉。'],
  ['_0c10wx61bs374.28d5fa85.async.js','components_drawer_index_en-US_md_1jc2a1rvf9xgy.b61af477.async.js','CUI Genie','Restore the drawer from its trigger.'],
] : [
  ['_0ofuujjfhrg_z.5bce8686.async.js','components_modal_index_zh-CN_md_0kulmx-e3k5xz.60515fad.async.js','CUI 共享表面','点击按钮，体验展开与收回。'],
  ['_17eh3fygg3ljk.f71c69ab.async.js',null,'CUI shared surface','Expand the dialog from its trigger button.'],
];
for (const [registry, explicitPage, title, description] of configs) {
  const path = join(dist,registry);
  const original = await readFile(path,'utf8');
  {
    const start = original.indexOf('"'+basic+'":');
    const end = original.indexOf(',"'+following+'":',start);
    if(start < 0 || end < 0) throw Error('Unexpected upstream demo map');
    const old = original.indexOf(`,"${id}":`, start);
    const basicEnd = old >= 0 && old < end ? old : end;
    const item = original.slice(start,basicEnd);
    const [,react,antd] = item.match(/context:\{react:(\w+),antd:(\w+)\}/);
    const extra = item.replaceAll(basic,id)
      .replace(/lazy\(\(\)=>e\.A\(\d+\)\)/,`lazy(()=>import('/${bundle}').then(m=>({default:m.createDemo(${react}.default,${antd})})))`)
      .replace(/value:e\.r\(\d+\)\.default/,()=>`value:${JSON.stringify(demo)}`)
      .replace(/title:"[^"]*",description:"[^"]*"/,()=>`title:${JSON.stringify(title)},description:${JSON.stringify(description)}`);
    await writeFile(path,original.slice(0,basicEnd)+','+extra+original.slice(end));
  }
  const candidates = explicitPage ? [explicitPage] : (await readdir(dist)).filter(n=>n.startsWith('components_modal_index_en-US_md_'));
  for(const file of candidates){
    const target=join(dist,file), body=await readFile(target,'utf8');
    const start=body.indexOf('{demo:{id:"'+basic+'"');
    if(start<0) continue;
    const end=body.indexOf(',{demo:{id:"'+following+'"',start);
    if(end<0)throw Error('Unexpected upstream demo grid');
    const meta=body.slice(start,end).split('previewerProps:')[0].replace(basic,id);
    const item=meta+'previewerProps:'+JSON.stringify({title,pkgDependencyList:{react:'19.3.1',antd:'6.7.2'},filename:`components/${component}/demo/${name}.tsx`,jsx:demo,description:`<p>${description}</p>`})+'}';
    // The published HTML was pre-rendered by upstream. Append our item after hydration.
    const at = body.indexOf(`,{demo:{id:"${id}"`,start);
    const hook = drawer ? 's' : 'c';
    const hydrated = body.indexOf(',...'+hook+'.useSyncExternalStore(', start);
    const baseEnd = hydrated >= 0 && hydrated < end ? hydrated : at < 0 ? end : at;
    await writeFile(target,body.slice(0,baseEnd)+',...'+hook+'.useSyncExternalStore(()=>()=>{},()=>true,()=>false)?['+item+']:[]'+body.slice(end));
  }
}
}
