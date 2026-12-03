/** One policy per browser window, shared even by separately built CUI integrations. */
export const CUI_STORAGE_KEY = 'cui.enabled.v1';
const slot = Symbol.for(CUI_STORAGE_KEY);
interface Policy { get(): boolean; set(value:boolean): void; subscribe(callback:()=>void):()=>void }
function browserPolicy(): Policy | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window as Window & { [slot]?: Policy };
  if (host[slot]) return host[slot];
  let enabled = true;
  try { enabled = localStorage.getItem(CUI_STORAGE_KEY) !== 'off'; } catch { /* Memory-only preference. */ }
  const listeners = new Set<()=>void>();
  function publish(value:boolean) {
    if (value === enabled) return;
    enabled = value;
    window.dispatchEvent(new CustomEvent('cui:enabled-change',{detail:{enabled}}));
    for (const callback of [...listeners]) callback();
  }
  window.addEventListener('storage', e => {
    if (e.storageArea === localStorage && (e.key === CUI_STORAGE_KEY || e.key === null)) publish(e.newValue !== 'off');
  });
  return host[slot] = {
    get:()=>enabled,
    set(value) {
      if (typeof value !== 'boolean') throw new TypeError('Expected boolean CUI preference');
      try { localStorage.setItem(CUI_STORAGE_KEY,value?'on':'off'); } catch { /* Private browsing. */ }
      publish(value);
    },
    subscribe(callback) { listeners.add(callback); return ()=>{listeners.delete(callback);}; },
  };
}
export const isCuiEnabled = () => browserPolicy()?.get() ?? false;
export const setCuiEnabled = (enabled:boolean) => browserPolicy()?.set(enabled);
export const subscribeCui = (callback:()=>void) => browserPolicy()?.subscribe(callback) ?? (()=>{});
