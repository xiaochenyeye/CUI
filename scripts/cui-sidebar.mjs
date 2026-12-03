import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Reuse the official menu items (routes, subtitles and selected keys), not anchor shortcuts.
function regroup(groups) {
  const routes = ['collapse', 'drawer', 'modal', 'popover'];
  const slots = new Map();
  const rest = groups.map(group => !group.title ? group : { ...group, children: group.children.filter(item => {
    const slug = item.link?.match(/^\/components\/([a-z]+)(?:-cn)?\/?$/)?.[1];
    if (!routes.includes(slug)) return true;
    slots.set(slug, item); return false;
  }) });
  const index = rest.findIndex(group => group.title);
  if (slots.size !== routes.length || index < 0) return groups;
  rest.splice(index, 0, { ...rest[index], title: 'CUI', children: routes.map(slug => slots.get(slug)) });
  return rest;
}
export async function sourceSidebar(site) {
  const file = join(site,'.dumi/hooks/useMenu.tsx');
  const text = await readFile(file,'utf8');
  if (text.includes('function regroup(')) return;
  const anchor = 'const menuItems = useMemo';
  if (!text.includes(anchor)) throw Error('Unknown sidebar source');
  const helper = regroup.toString().replace('regroup(groups)', 'regroup(groups: typeof sidebarItems)');
  await writeFile(file,text.replace('const sidebarItems = [...(sidebarData ?? [])];', `let sidebarItems = [...(sidebarData ?? [])];\n    ${helper}\n    if (pathname.startsWith('/components/')) sidebarItems = regroup(sidebarItems);`));
}
export async function publishedSidebar(dist) {
  const file = join(dist,'_0dm7hd2k_kj-y.4bc2b56a.async.js');
  const text = await readFile(file,'utf8');
  if (text.includes('function regroup(')) return;
  const anchor='return[(0,r.useMemo)(()=>{let e=[...a??[]];if(i.startsWith("/docs/spec"))';
  if(!text.includes(anchor)) throw Error('Unknown published sidebar');
  // The official SSR HTML still has the original categories; preserve it for hydration.
  await writeFile(file,text.replace(anchor,`const cuiReady=r.useSyncExternalStore(()=>()=>{},()=>true,()=>false);if(cuiReady&&i.startsWith('/components/'))a=(${regroup.toString()})(a??[]);`+anchor));
}
