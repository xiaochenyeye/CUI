import React, { useState } from 'react';
import { isCuiEnabled, subscribeCui } from 'antd/es/_util/cui-runtime';
import { Collapse } from 'antd';

const App: React.FC = () => {
  const enabled = React.useSyncExternalStore(subscribeCui, isCuiEnabled, () => false);
  const [open, setOpen] = useState(false);
  return <>
    {enabled && <style>{`
      .cui-crt-screen { overflow:hidden; position:relative; border-radius:6px; background:#102425; color:#dcf1e2; }
      .cui-crt-picture { padding:22px; background:linear-gradient(145deg,#223b39,#102425 72%); }
      .cui-crt-picture h3 { margin:0 0 6px; color:inherit; } .cui-crt-picture p { margin:0; }
      .cui-crt-screen::after { content:''; position:absolute; inset:0; pointer-events:none; background:repeating-linear-gradient(0deg,transparent 0 3px,#142a292e 3px 4px); }
      @media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
        .cui-crt-on .cui-crt-picture { animation:cui-crt-lock 420ms both; }
        .cui-crt-on::before { content:''; position:absolute; left:0; right:0; top:50%; height:2px; z-index:1; pointer-events:none; background:#acd6be; animation:cui-crt-line 300ms ease-out both; }
        @keyframes cui-crt-line { 0%{transform:scaleX(.08);opacity:.1} 42%{transform:scaleX(.92);opacity:.8} 100%{transform:scaleX(1);opacity:0} }
        @keyframes cui-crt-lock { 0%,20%{transform:scaleY(.02);opacity:.25} 60%{transform:translateX(-3px) scaleY(.92) skewX(-1.6deg);opacity:.88} 70%{transform:translateX(2px) scaleY(1.01) skewX(1deg)} 81%{transform:translateX(-1px)} 100%{transform:none;opacity:1} }
      }
    `}</style>}
    <Collapse activeKey={open ? ['signal'] : []} onChange={keys => setOpen(keys.includes('signal'))} items={[{
      key: 'signal', label: '打开电视信号', children: <div className={enabled ? 'cui-crt-screen' + (open ? ' cui-crt-on' : '') : undefined}>
        <div className={enabled ? 'cui-crt-picture' : undefined}><h3>深夜放映室</h3><p>末班电车驶过站台，今晚的电影开始了。</p></div>
      </div>,
    }]} />
  </>;
};
export default App;
