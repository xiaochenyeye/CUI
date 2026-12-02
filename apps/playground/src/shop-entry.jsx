import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { legacy_createStore as createStore, applyMiddleware } from 'redux';
import { thunk } from 'redux-thunk';
import App from './vendor/redux-shop/containers/App';
import reducers from './vendor/redux-shop/reducers';
import { getAllProducts } from './vendor/redux-shop/actions';
import { Integration } from './shop-region';
import '@gpu-ui/react/region.css';
import './shop.css';

const store = createStore(reducers, applyMiddleware(thunk));
store.dispatch(getAllProducts());
const native = new URLSearchParams(location.search).get('renderer') === 'dom';
function Trial() {
  const [shadow, setShadow] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [lastReport, report] = useState(null);
  function retry() { setShadow(false); report(null); setGeneration(value => value + 1); }
  return <>
    <aside aria-label="编译验收"><h1>购物车接入验收</h1>
      <p>商品摘要由{native ? '原生 DOM' : 'GPU'}显示；加购、库存与结算由原购物车管理。</p>
      <a href={native ? '/shop.html' : '/shop.html?renderer=dom'}>{native ? '查看 GPU 版' : '查看 DOM 对照版'}</a>
      {!native && <> <button onClick={() => setShadow(true)}>启用不支持的阴影</button> <button onClick={retry}>恢复支持样式并重试</button></>}
      {lastReport && <p role="status">已回退到 DOM · {lastReport.code} · {lastReport.nodeId ?? '区域'} · {lastReport.property ?? '运行时'} · {lastReport.message}</p>}
    </aside>
    <Integration.Provider value={{ native, shadow, report, generation }}><Provider store={store}><App /></Provider></Integration.Provider>
  </>;
}
createRoot(document.getElementById('shop')).render(<StrictMode><Trial /></StrictMode>);
