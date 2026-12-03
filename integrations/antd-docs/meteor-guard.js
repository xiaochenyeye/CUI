// Installed in the document head before the first body paint, also used for SPA clicks.
(() => {
  const root = document.documentElement;
  const switchKey = 'cui.enabled.v1';
  function isCuiEnabled() {
    const store = globalThis[Symbol.for(switchKey)];
    if (store) return store.get();
    try { return localStorage.getItem(switchKey) !== 'off'; } catch { return true; }
  }
  let timeout;
  function release() {
    clearTimeout(timeout);
    root.removeAttribute('data-meteor-handoff');
    root.style.removeProperty('--meteor-image');
    root.style.removeProperty('--meteor-top');
  }
  function cover(intent) {
    release();
    if (!isCuiEnabled() || !intent || !/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(intent.image) || intent.image.length > 400000 || matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) return false;
    root.style.setProperty('--meteor-image', `url("${intent.image}")`);
    root.style.setProperty('--meteor-top', `${Math.min(innerHeight,Math.max(0,Number(intent.top)||0))}px`);
    root.setAttribute('data-meteor-handoff','');
    timeout = setTimeout(release, 1600);
    return true;
  }
  const style = document.createElement('style');
  style.textContent = 'html[data-meteor-handoff]::after{content:"";position:fixed;inset:var(--meteor-top) 0 0;background:Canvas var(--meteor-image) center/100% 100% no-repeat;pointer-events:none;z-index:21}';
  document.head.append(style);
  window.cuiMeteorGuard = { cover, release };
  function sync() {
    if (isCuiEnabled()) return;
    release();
    try {
      sessionStorage.removeItem('cui.docs.meteor.v1');
      sessionStorage.removeItem('cui.docs.glass.handoff');
    } catch { /* Storage unavailable. */ }
  }
  window.addEventListener('cui:enabled-change', sync);
  window.addEventListener('storage', event => { if (!event.key || event.key === switchKey) sync(); });
  sync();
  if (!isCuiEnabled()) return;
  try {
    const intent = JSON.parse(sessionStorage.getItem('cui.docs.meteor.v1'));
    if (intent?.path === location.pathname.replace(/\/$/,'') && Date.now()-intent.at < 7000) cover(intent);
  } catch { release(); }
})();
