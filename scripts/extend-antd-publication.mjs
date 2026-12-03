import { publishedSidebar } from './cui-sidebar.mjs';
// Extend the official 6.7.2 publication's existing Dumi demo registry for local preview.
import { readFile, writeFile, readdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import ts from 'typescript';
const site = resolve(process.argv[2] || '.upstream/antd-site');
const dist = join(site, '.published');
await publishedSidebar(dist);
for (const script of ['component-navigation.js', 'glass-surface.js', 'ink-navigation.js','meteor-art.js','meteor-guard.js']) {
  await copyFile(new URL('../integrations/antd-docs/' + script, import.meta.url), join(dist, script));
}
// The handoff guard must run while parsing <head>, before destination content paints.
const guard = '<script src="/meteor-guard.js"></script>';
for (const path of await readdir(dist,{recursive:true})) {
  if (!path.endsWith('index.html') || path.startsWith('~demos')) continue;
  const file = join(dist,path), html = await readFile(file,'utf8');
  if (!html.includes(guard)) await writeFile(file,html.replace('<head>','<head>'+guard));
}
// All routes share the upstream entry, including SPA visits starting outside /components/.
const entry = join(dist, 'umi.b9bbe229.js');
const bootstrap = "\n;void import('/component-navigation.js').catch(()=>{});\n";
const shell = await readFile(entry, 'utf8');
if (!shell.includes(bootstrap)) await writeFile(entry, shell + bootstrap);
await copyFile(join(site,'components/_util/cui-runtime/index.js'),join(dist,'cui-runtime.js'));
for (const component of ['modal','drawer','collapse','popover']) {
const drawer = component === 'drawer';
const collapse = component === 'collapse';
const popover = component === 'popover';
const name = popover ? 'cui-genie' : collapse ? 'cui-crt' : drawer ? 'cui-edge' : 'cui-shared';
const demo = await readFile(join(site, 'components', component, 'demo', name+'.tsx'), 'utf8');
const source = demo.replace(/^import .*?;\r?\n/gm, '').replace('export default App;', 'return App;');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
const bundle = popover ? 'cui-popover-demo.js' : collapse ? 'cui-collapse-demo.js' : drawer ? 'cui-drawer-demo.js' : 'cui-official-demo.js';
await writeFile(join(dist,bundle), `import {isCuiEnabled,subscribeCui,setCuiEnabled,popoverGenie,playDrawerReveal,createParticleTransition,playParticleOpacity,defaultRecipe,resolveRecipe,serializeRecipe} from './cui-runtime.js';\nexport function createDemo(React, {Button,Modal,Drawer,Collapse,Popover}) {\nconst {useRef,useLayoutEffect,useState}=React;\n${js}\n}`);
const id = popover ? 'popover-demo-cui-genie' : collapse ? 'collapse-demo-cui-crt' : drawer ? 'components-drawer-demo-cui-edge' : 'modal-demo-cui-shared';
const basic = popover ? 'popover-demo-basic' : collapse ? 'collapse-demo-basic' : drawer ? 'components-drawer-demo-basic-right' : 'modal-demo-basic';
const following = popover ? 'popover-demo-triggertype' : collapse ? 'collapse-demo-size' : drawer ? 'components-drawer-demo-placement' : 'modal-demo-async';
const configs = popover ? [
  ['_1zx5y1cwhwzhy.c63d5b18.async.js','_19de_0in1iwvf.3893a21a.async.js','CUI 神奇气泡','从箭头尖端展开气泡。'],
  ['_1p5uzgjbssj23.8420ef33.async.js','_0t_9gqp9w9mrk.ac95f0fc.async.js','CUI Genie popover','Unfold a popover from its arrow tip.'],
] : collapse ? [
  ['_1fyvjl0z7ypne.edb1d128.async.js','components_collapse_index_zh-CN_md_18f7x6n7e10mg.8c31f77e.async.js','CUI 电视开机','展开面板，体验老电视接通信号的瞬间。'],
  ['_0nkv85918b1on.95fa40ba.async.js','components_collapse_index_en-US_md_1x4___jdcltds.cecad80d.async.js','CUI CRT power-on','Expand the panel to tune into a late-night film.'],
] : drawer ? [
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
    const hook = collapse && file.includes('en-US') ? 'i' : (drawer || popover) ? 's' : 'c';
    const hydrated = body.indexOf(',...'+hook+'.useSyncExternalStore(', start);
    const baseEnd = hydrated >= 0 && hydrated < end ? hydrated : at < 0 ? end : at;
    await writeFile(target,body.slice(0,baseEnd)+',...'+hook+'.useSyncExternalStore(()=>()=>{},()=>true,()=>false)?['+item+']:[]'+body.slice(end));
  }
}
}
