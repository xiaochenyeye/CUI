// node --experimental-strip-types --test packages/motion-author/server/author-model.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { authorModel } from './author-model.ts';

async function listen(handler, t) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('local motion author HTTP contract', async t => {
  const key = 'dummy-only-api-key';
  const patch = {patch: {exit: {effect: 'fade', durationMs: 300}}};
  let completion = patch;
  let hold;
  let waiting;
  let calls = 0;
  let last;
  const upstream = await listen(async (req, res) => {
    calls++;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    last = {url: req.url, headers: req.headers, body: JSON.parse(Buffer.concat(chunks))};
    waiting?.();
    if (hold) await hold;
    res.end(JSON.stringify({choices:[{message:{content: JSON.stringify(completion)}}]}));
  }, t);
  let middleware;
  authorModel().configureServer({middlewares:{use(fn) { middleware = fn; }}});
  const base = await listen((req,res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }), t);
  const envNames = ['CUI_AI_BASE_URL', 'CUI_AI_MODEL', 'CUI_AI_API_KEY'];
  const env = envNames.map(name => process.env[name]);
  t.after(() => envNames.forEach((name, i) => { if (env[i] === undefined) delete process.env[name]; else process.env[name] = env[i]; }));
  for (const name of envNames) delete process.env[name];
  const binding = {id:'docs', label:'Docs', kind:'navigation', destination:'/docs'};
  const input = {text:'淡出300毫秒', binding};
  const post = (body = input, headers = {}) => fetch(`${base}/api/motion-author`, {method:'POST', headers:{'content-type':'application/json', origin:base, ...headers}, body:JSON.stringify(body)});
  const missing = await post();
  assert.equal(missing.status,503);
  assert.deepEqual(await missing.json(),{code:'NOT_CONFIGURED'});
  Object.assign(process.env, {CUI_AI_BASE_URL:upstream + '/v1/', CUI_AI_MODEL:'mock-model', CUI_AI_API_KEY:key});
  assert.equal((await post(input,{origin:'https://elsewhere.test'})).status,403);
  assert.equal((await post(input,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await post({...input,current:{version:1,bindingId:'another'}})).status,400);
  assert.equal((await post({...input,text:'x'.repeat(17_000)})).status,413);
  assert.equal(calls,0);
  assert.deepEqual(await (await post()).json(),patch);
  assert.equal(last.url,'/v1/chat/completions');
  assert.equal(last.headers.authorization,`Bearer ${key}`);
  assert.equal(last.body.model,'mock-model');
  assert.deepEqual(JSON.parse(last.body.messages[1].content),input);
  assert.ok(!JSON.stringify(last.body).includes(key));
  completion = {clarification:'要修改进入还是退出？'};
  assert.deepEqual(await (await post()).json(),completion);
  for (const invalid of [{clarification:key}, {patch:{}}, {patch:{enter:{effect:'shared',durationMs:100}}}, {patch:{exit:{effect:'none',durationMs:100}}}, {patch:{exit:{effect:'fade',durationMs:2001}}}, {error:'x'.repeat(35_000)}]) {
    completion = invalid;
    const response = await post();
    assert.equal(response.status,502);
    assert.deepEqual(await response.json(),{code:'INVALID_MODEL_RESPONSE'});
  }
  completion = patch;
  let release;
  hold = new Promise(resolve => {release = resolve;});
  const start = async () => {
    const pending = new Promise(resolve => {waiting = resolve;});
    const response = post();
    await pending;
    return {response};
  };
  const first = await start();
  const second = await start();
  try { assert.equal((await post()).status,429); }
  finally { release(); }
  assert.equal((await first.response).status,200);
  assert.equal((await second.response).status,200);
});
