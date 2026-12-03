import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd6/es/locale/zh_CN';
import CollapseDemo from '../antd-docs/cui-crt';
import DrawerDemo from '../antd-docs/cui-edge';
import ModalDemo from '../antd-docs/cui-shared';
import PopoverDemo from '../antd-docs/cui-genie';

import { isCuiEnabled, setCuiEnabled, subscribeCui } from 'antd/es/_util/cui-runtime';
function MasterSwitch() {
  const enabled=React.useSyncExternalStore(subscribeCui,isCuiEnabled,()=>false);
  return <button className="master" type="button" role="switch" aria-label="CUI 总开关" aria-checked={enabled} onClick={()=>setCuiEnabled(!enabled)}><strong>CUI 总开关</strong><span>{enabled?'已开启 · 使用 CUI 动效':'已关闭 · 使用 AntD 原生动效'}</span></button>;
}
createRoot(document.getElementById('policy')).render(<MasterSwitch />);
const samples = [['折叠面板 · 电视开机', CollapseDemo], ['抽屉 · 神奇效果', DrawerDemo], ['弹窗 · 粒子重组', ModalDemo], ['气泡卡片 · 悬停展开', PopoverDemo]];
createRoot(document.getElementById('samples')).render(<ConfigProvider locale={zhCN}>{samples.map(([name,Demo])=><section key={name} aria-label={name}><h2>{name}</h2><Demo /></section>)}</ConfigProvider>);
