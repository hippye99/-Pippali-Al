const { test } = require('node:test'), assert = require('node:assert/strict'), { execFileSync, spawn } = require('node:child_process'), { DatabaseSync } = require('node:sqlite'), { once } = require('node:events'), { createServer } = require('node:http');
const { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } = require('node:fs'), { tmpdir } = require('node:os'), { join, resolve } = require('node:path'), { generateKeyPairSync, randomUUID, sign } = require('node:crypto');
const pause = ms => new Promise(done => setTimeout(done, ms));

// 用本机生成的密钥冒充 Google 的签名密钥，全程不访问外网
test('several studios: invite codes, creation, isolation and quotas', { timeout: 180000 }, async t => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const certs = createServer((_, response) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'one', alg: 'RS256', use: 'sig' }] })); });
  await new Promise(done => certs.listen(0, '127.0.0.1', done)); const certsUrl = 'http://127.0.0.1:' + certs.address().port;
  const web = resolve(__dirname, '..'), directory = mkdtempSync(join(tmpdir(), 'pippali-studios-')), probe = createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done)); const port = probe.address().port; await new Promise(done => probe.close(done));
  const base = 'http://127.0.0.1:' + port, server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: web, env: { ...process.env, PIPPALI_DATA_DIR: directory, PIPPALI_GOOGLE_CERTS_URL: certsUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; server.stdout.on('data', chunk => logs += chunk); server.stderr.on('data', chunk => logs += chunk);
  let worker, registry;
  t.after(async () => { certs.close(); registry?.close(); if (worker && worker.exitCode === null) { const closed = once(worker, 'exit'); worker.kill('SIGTERM'); await closed; } if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill('SIGTERM'); const timer = setTimeout(() => server.kill('SIGKILL'), 3000); await closed; clearTimeout(timer); } rmSync(directory, { recursive: true, force: true }); });
  async function api(path, method = 'GET', body, cookie) {
    const response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
    const text = await response.text(), set = response.headers.getSetCookie(); let value = text; try { value = JSON.parse(text); } catch {}
    const pick = name => set.find(item => item.startsWith(name + '=') && !item.startsWith(name + '=;'))?.split(';')[0];
    return { status: response.status, body: value, set, session: pick('pippali_session') && [pick('pippali_session'), pick('pippali_studio')].join('; '), state: pick('pippali_google'), guest: pick('pippali_guest') };
  }
  for (let i = 0; ; i++) { try { if ((await api('/api/settings')).status === 200) break; } catch {} if (i > 150 || server.exitCode !== null) throw Error(logs); await pause(50); }
  const clientId = '123456789012-abcdefghijklmnop.apps.googleusercontent.com', encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  function token(nonce, claims = {}, header = {}, key = keys.privateKey) {
    const now = Math.floor(Date.now() / 1000), head = encode({ alg: 'RS256', kid: 'one', ...header }) + '.' + encode({ iss: 'https://accounts.google.com', aud: clientId, nonce, iat: now, exp: now + 3600, sub: 'g-1', email: 'boss@gmail.com', email_verified: true, ...claims });
    return head + '.' + sign('RSA-SHA256', Buffer.from(head), key).toString('base64url');
  }
  async function google(mode, claims, { header, key, cookie, change } = {}) {
    const begin = await api('/api/session/google', 'POST', { mode }, cookie); assert.equal(begin.status, 200, JSON.stringify(begin.body));
    const body = { state: begin.body.state, token: token(begin.body.nonce, claims, header, key), ...(change?.(begin.body) || {}) };
    return { ...(await api('/api/session/google', 'PUT', body, [begin.state, cookie].filter(Boolean).join('; '))), again: () => api('/api/session/google', 'PUT', body, cookie) };
  }
  const ask = (guest, body) => api('/api/guest', 'POST', body, guest), nameOf = async session => (await api('/api/settings', 'GET', undefined, session)).body.name;
  const addProject = (session, name) => api('/api/projects', 'POST', { name, description: '', kind: 'video' }, session);
  let owner, guest, maker, helper;

  await t.test('only a current invite code lets someone in, and it lets them in directly', async () => {
    assert.equal((await api('/api/invite', 'POST')).status, 400);
    owner = (await api('/api/account/setup', 'POST', { name: '负责人', login: 'boss', password: 'test-password-1' })).session;
    await api('/api/settings', 'PATCH', { google_client_id: clientId }, owner); await api('/api/settings', 'PATCH', { name: '主工作室' }, owner); assert.equal((await addProject(owner, '主工作室的项目')).status, 201);
    ({ guest } = await google('login', { sub: 'g-5', email: 'New@gmail.com' }));
    assert.deepEqual((await api('/api/invite', 'GET', undefined, owner)).body, { code: null, people: 1, limit: null, plan: null });
    assert.equal((await api('/api/invite', 'POST')).status, 401);
    const first = (await api('/api/invite', 'POST', undefined, owner)).body.code; assert.match(first, /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
    const code = (await api('/api/invite', 'POST', undefined, owner)).body.code; assert.notEqual(code, first);
    for (const [bad, status] of [[undefined, 400], ['', 400], [5, 400], ['ABC', 404], [first, 404], ['%%%%%%%%', 400]]) assert.equal((await ask(guest, { action: 'join', code: bad })).status, status, String(bad));
    assert.equal((await ask(undefined, { action: 'join', code })).status, 401);
    const joined = await ask(guest, { action: 'join', code: ' ' + code.toLowerCase().replace('-', ' ') }); assert.equal(joined.status, 200, JSON.stringify(joined.body)); helper = joined.session;
    const people = (await api('/api/members', 'GET', undefined, owner)).body.members, added = people.find(item => item.name === 'New'); assert.equal(added.role, 'member'); assert.equal(added.joined, true);
    assert.equal((await api('/api/projects', 'GET', undefined, helper)).body.projects.length, 1); assert.equal((await api('/api/invite', 'POST', undefined, helper)).status, 403);
    assert.equal((await api('/api/guest', 'GET', undefined, guest)).status, 401);
    assert.equal((await api('/api/invite', 'DELETE', undefined, owner)).body.code, null);
    const late = (await google('login', { sub: 'g-6', email: 'late@gmail.com' })).guest; assert.equal((await ask(late, { action: 'join', code })).status, 404);
    for (let i = 0; i < 9; i++) await ask(late, { action: 'join', code: 'ABCDEFG' + (i + 2) }); assert.equal((await ask(late, { action: 'join', code })).status, 429);
  });

  await t.test('creating a free studio opens an empty, separate space', async () => {
    ({ guest } = await google('login', { sub: 'g-7', email: 'maker@gmail.com' }));
    assert.equal((await ask(undefined, { action: 'create' })).status, 401); assert.equal((await ask(guest, { action: 'other' })).status, 400);
    // 连点两次也只会有一个
    const both = await Promise.all([ask(guest, { action: 'create' }), ask(guest, { action: 'create' })]), made = both.find(item => item.status === 200); assert.equal(both.filter(item => item.status === 200).length, 1); maker = made.session;
    assert.equal(readdirSync(join(directory, 'studios')).length, 1);
    assert.equal(await nameOf(maker), 'maker的工作室'); assert.equal(await nameOf(owner), '主工作室');
    assert.deepEqual((await api('/api/projects', 'GET', undefined, maker)).body.projects, []); assert.equal((await api('/api/members', 'GET', undefined, maker)).body.members[0].role, 'owner');
    assert.match((await api('/projects', 'GET', undefined, maker)).body, /maker的工作室/);
    const again = await google('login', { sub: 'g-7', email: 'maker@gmail.com' }); assert.ok(again.session); assert.equal(await nameOf(again.session), 'maker的工作室');
    const status = (await api('/api/guest', 'GET', undefined, maker)).body; assert.equal(status.signed_in, true); assert.equal(status.free_studio, readdirSync(join(directory, 'studios'))[0]); assert.equal((await ask(maker, { action: 'create' })).status, 409);
  });

  await t.test('neither side can read or enter the other', async () => {
    const mine = (await addProject(maker, '自己的项目')).body.id, theirs = (await api('/api/projects', 'GET', undefined, owner)).body.projects[0].id, id = (await api('/api/guest', 'GET', undefined, maker)).body.free_studio;
    assert.ok(mine && theirs); assert.equal((await api('/api/projects/' + mine, 'GET', undefined, maker)).status, 200); assert.equal((await api('/api/projects/' + mine, 'GET', undefined, owner)).status, 404); assert.equal((await api('/api/projects/' + theirs, 'GET', undefined, maker)).status, 404);
    // 换掉工作室编号也没用：登录凭据只在自己的工作室里有效
    const only = session => session.split('; ')[0]; assert.equal((await api('/api/projects', 'GET', undefined, only(owner) + '; pippali_studio=' + id)).body.projects[0].id, theirs);
    for (const studio of ['main', '../..', 'f'.repeat(32)]) assert.equal((await api('/api/projects', 'GET', undefined, only(maker) + '; pippali_studio=' + studio)).status, 401, studio);
    assert.equal((await ask(helper, { action: 'enter', studio: id })).status, 403); assert.equal((await ask(maker, { action: 'enter', studio: 'main' })).status, 403); assert.equal((await ask(maker, { action: 'enter', studio: 'nope' })).status, 404);
  });

  await t.test('a free studio keeps to its plan and to public services', async () => {
    for (const [path, method, body] of [['/api/invite', 'POST'], ['/api/members', 'POST', { name: '甲', login: 'jia', role: 'member' }], ['/api/settings', 'PATCH', { google_client_id: '' }]]) assert.equal((await api(path, method, body, maker)).status, 403, path);
    const image = new FormData(); image.set('file', new File([Buffer.from('89504e470d0a1a0a', 'hex')], 'a.png')); assert.equal((await api('/api/settings/brand/logo', 'PUT', image, maker)).status, 403);
    assert.equal((await addProject(maker, '二')).status, 201); assert.equal((await addProject(maker, '三')).status, 201); assert.equal((await addProject(maker, '四')).status, 403); assert.equal((await addProject(owner, '主工作室不限')).status, 201);
    const system = (await api('/api/settings/system', 'GET', undefined, maker)).body; assert.equal(system.directory, ''); assert.equal(system.limit, 2); assert.equal(system.mcp.ready, false); assert.ok(!JSON.stringify(system).includes(directory));
    const service = base_url => ({ kind: 'api_key', name: '文本', base_url, model: 'm', token: 'not-a-real-key', input_price_cents: 1, output_price_cents: 1 });
    for (const address of ['http://127.0.0.1:9/v1', 'http://localhost:9/v1', 'https://127.0.0.1/v1', 'https://[::1]/v1', 'https://10.0.0.8/v1', 'https://169.254.169.254/v1', 'https://[::ffff:127.0.0.1]/v1']) { const result = await api('/api/connections', 'POST', service(address), maker); assert.equal(result.status, 400, address); assert.match(result.body.error, /公网/, address); }
    assert.ok(!/公网/.test((await api('/api/connections', 'POST', service('http://127.0.0.1:9/v1'), owner)).body.error || ''));
  });

  await t.test('the included model is counted, refunded, capped and never exposed', async () => {
    // 冒充模型服务：记录收到的密钥，按需要失败
    let mode = 'ok', seen = [], calls = 0; const secret = 'sk-main-' + randomUUID();
    const script = JSON.stringify({ title: '取快递', logline: '一句话', scenes: [{ heading: '门口', duration_seconds: 30, visual: '小狗出门', narration: '出发', dialogue: '' }] });
    const upstream = createServer((request, response) => { let body = ''; request.on('data', part => body += part); request.on('end', () => { response.setHeader('content-type', 'application/json');
      if (request.url.endsWith('/models')) return response.end(JSON.stringify({ data: [{ id: 'cheap-text' }] }));
      calls++; seen.push(request.headers.authorization); if (mode === 'down') { response.statusCode = 500; return response.end('{}'); }
      const asked = JSON.parse(body); response.end(JSON.stringify({ usage: { prompt_tokens: 1000, completion_tokens: 500 }, choices: [{ finish_reason: 'stop', message: asked.tools ? { content: '好的 ' + secret } : { content: script } }] })); }); });
    await new Promise(done => upstream.listen(0, '127.0.0.1', done)); t.after(() => { upstream.closeAllConnections(); upstream.close(); });
    const address = 'http://127.0.0.1:' + upstream.address().port + '/v1', list = async session => (await api('/api/connections?use=text&kind=api_key', 'GET', undefined, session)).body.connections;
    const service = (await api('/api/connections', 'POST', { kind: 'api_key', name: '便宜的', base_url: address, model: 'cheap-text', api_key: secret, input_price_cents: 100, output_price_cents: 400 }, owner)).body; assert.ok(service.id, JSON.stringify(service));
    assert.deepEqual(await list(maker), []); assert.equal((await api('/api/included-model', 'PUT', { connection_id: service.id }, owner)).status, 400);
    assert.equal((await api('/api/connections/' + service.id + '/check', 'POST', {}, owner)).status, 200);
    for (const session of [maker, helper]) { assert.equal((await api('/api/included-model', 'PUT', { connection_id: service.id }, session)).status, 403); assert.equal((await api('/api/included-model', 'GET', undefined, session)).status, 403); }
    assert.equal((await api('/api/included-model', 'PUT', { connection_id: service.id }, owner)).body.ready, true);

    const [included] = await list(maker); assert.equal(included.id, 'included'); assert.equal(included.model, 'cheap-text'); assert.deepEqual(included.uses, { total: 20, left: 20, once: true });
    assert.ok(!JSON.stringify(included).includes('127.0.0.1')); assert.ok(!JSON.stringify(included).includes(secret.slice(-4))); assert.ok(!(await list(owner)).some(item => item.uses));
    assert.ok(!(await api('/api/connections', 'GET', undefined, maker)).body.connections.some(item => item.uses)); assert.equal((await api('/api/connections/included/check', 'POST', {}, maker)).status, 404);
    const left = async () => (await list(maker)).find(item => item.uses).uses.left, tools = [{ type: 'function', function: { name: 'canvas_read', description: '读', parameters: { type: 'object', properties: {} } } }];
    const say = (messages, extra = {}) => api('/api/agent', 'POST', { connection_id: 'included', messages, tools, ...extra }, maker), user = { role: 'user', content: '你好' };

    // 一次请求里的多轮只算一次，轮数有上限，不能凭空续
    const first = await say([user]); assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(first.body.uses.left, 19); assert.ok(!JSON.stringify(first.body).includes(secret)); assert.equal(seen.at(-1), 'Bearer ' + secret);
    const next = [user, { role: 'assistant', content: '我看看' }]; assert.equal((await say(next)).status, 409); assert.equal((await say(next, { run_id: 'f'.repeat(32) })).status, 409);
    for (let i = 0; i < 11; i++) assert.equal((await say(next, { run_id: first.body.run_id })).status, 200); assert.equal((await say(next, { run_id: first.body.run_id })).status, 409); assert.equal(await left(), 19);
    const before = calls; assert.equal((await say([{ role: 'user', content: '长'.repeat(39_000) }, { role: 'user', content: '长'.repeat(39_000) }, { role: 'user', content: '长'.repeat(5_000) }])).status, 413); assert.equal(calls, before);
    mode = 'down'; const failed = await say([user]); assert.equal(failed.status, 502); assert.match(failed.body.error, /没有扣次数/); assert.equal(await left(), 19); mode = 'ok';

    // 剧本：不收单价，生成才扣，失败退回
    const project = (await api('/api/projects', 'GET', undefined, maker)).body.projects[0].id, quote = async () => (await api('/api/scripts', 'POST', { project_id: project, connection_id: 'included', topic: '小狗取快递', style: '自然', audience: '', duration_seconds: 30, input_price_cents: 999, output_price_cents: 999, max_tokens: 2048, request_key: randomUUID().replaceAll('-', '') }, maker)).body.script;
    const job = await quote(); assert.equal(job.estimated_cents, 0); assert.equal(await left(), 19);
    const ready = (await api('/api/scripts/' + job.id + '/generate', 'POST', {}, maker)).body.script; assert.equal(ready.state, 'ready', ready.error); assert.equal(ready.actual_cents, 0); assert.equal(await left(), 18);
    mode = 'down'; const broken = (await api('/api/scripts/' + (await quote()).id + '/generate', 'POST', {}, maker)).body.script; assert.equal(broken.state, 'failed'); assert.match(broken.error, /没有扣次数/); assert.equal(await left(), 18); mode = 'ok';

    // 同时发很多条也不会超额；用完后排到最后
    const burst = await Promise.all(Array.from({ length: 25 }, () => say([user]))); assert.equal(burst.filter(item => item.status === 200).length, 18); const over = burst.find(item => item.status !== 200); assert.equal(over.status, 403); assert.match(over.body.error, /20 次已经用完/); assert.equal(await left(), 0);
    const late = (await api('/api/scripts/' + (await quote()).id + '/generate', 'POST', {}, maker)); assert.equal(late.status, 403);
    const overview = (await api('/api/included-model', 'GET', undefined, owner)).body; assert.equal(overview.month.uses, 20); assert.equal(overview.month.studios, 1); assert.equal(overview.month.input, 31_000); assert.ok(Math.abs(overview.month.cents - 31 * (0.1 + 0.2)) < 1e-6, String(overview.month.cents));
    assert.equal((await api('/api/guest', 'GET', undefined, maker)).body.text_model, true);
    assert.equal((await api('/api/included-model', 'PUT', { connection_id: '' }, owner)).body.ready, false); assert.deepEqual(await list(maker), []); assert.equal((await say([user])).status, 400);
  });

  await t.test('limits lead to the upgrade page', async () => {
    for (const path of ['/projects', '/upgrade']) { const page = (await api(path, 'GET', undefined, maker)).body; assert.match(page, /\\"plan\\":\{\\"id\\":\\"free\\"/, path); }
    const page = (await api('/upgrade', 'GET', undefined, maker)).body; assert.match(page, /现在用的是免费方案/); assert.match(page, /当前方案/);
    assert.match((await api('/upgrade', 'GET', undefined, owner)).body, /不用升级/); assert.doesNotMatch((await api('/upgrade')).body, /现在用的是/);
  });

  await t.test('people can belong to several studios and switch between them', async () => {
    registry = new DatabaseSync(join(directory, 'runs.sqlite')); registry.exec("PRAGMA busy_timeout = 5000; UPDATE studios SET plan = 'studio'");
    const { code } = (await api('/api/invite', 'POST', undefined, maker)).body; assert.ok(code);
    const moved = await ask(helper, { action: 'join', code }); assert.equal(moved.status, 200); assert.equal(await nameOf(moved.session), 'maker的工作室'); assert.equal((await api('/api/projects', 'GET', undefined, helper)).status, 401);
    const page = (await api('/settings/account', 'GET', undefined, moved.session)).body; for (const name of ['主工作室', 'maker的工作室']) assert.ok(page.includes('<h3>' + name + '</h3>'), name);
    const back = await ask(moved.session, { action: 'enter', studio: 'main' }); assert.equal(await nameOf(back.session), '主工作室');
    const third = (await google('login', { sub: 'g-8', email: 'third@gmail.com' })).guest; assert.equal((await ask(third, { action: 'join', code })).status, 200);
    const full = (await google('login', { sub: 'g-9', email: 'fourth@gmail.com' })).guest, refused = await ask(full, { action: 'join', code }); assert.equal(refused.status, 409); assert.match(refused.body.error, /已满/);
    // 被移除后，再登录会回到还在的那个工作室
    const gone = (await api('/api/members', 'GET', undefined, maker)).body.members.find(item => item.login === 'New@gmail.com'); assert.equal((await api('/api/members/' + gone.id, 'DELETE', undefined, maker)).status, 200);
    assert.equal(await nameOf((await google('login', { sub: 'g-5', email: 'New@gmail.com' })).session), '主工作室');
  });

  await t.test('the worker finishes jobs in every studio, each in its own folder', { skip: !existsSync(resolve(web, '../.venv/bin/python')) }, async () => {
    const clip = join(directory, 'clip.mp4'); execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=#4769ce:s=320x180:r=24', '-t', '2', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
    const start = async session => { const form = new FormData(); form.append('videos', new File([readFileSync(clip)], 'clip.mp4', { type: 'video/mp4' })); form.set('title', '测试'); form.set('timeline', JSON.stringify({ version: 1, shots: [{ file: 'clip.mp4', in: 0, out: 1 }], audio: [], subtitles: [] })); const result = await api('/api/video-runs', 'POST', form, session); assert.ok(result.status < 300, JSON.stringify(result.body) + logs); const { id, quote } = result.body; assert.equal((await api('/api/runs/' + id, 'POST', { action: 'approve_cost', quote_id: quote?.id }, session)).status, 200, JSON.stringify(result.body)); return id; };
    const ids = [[await start(owner), owner, directory], [await start(maker), maker, join(directory, 'studios', readdirSync(join(directory, 'studios'))[0])]];
    let log = ''; worker = spawn(resolve(web, '../.venv/bin/python'), ['-m', 'game_frames.worker'], { cwd: resolve(web, '..'), env: { ...process.env, PIPPALI_DATA_DIR: directory } }); worker.stderr.on('data', chunk => log += chunk);
    for (const [id, session, home] of ids) { let run; for (let i = 0; i < 300; i++) { run = (await api('/api/runs/' + id, 'GET', undefined, session)).body; run = run.run || run; if (!['queued', 'running'].includes(run.state)) break; await pause(200); } assert.equal(run.state, 'awaiting_review', JSON.stringify([run.state, run.error, log])); assert.ok(existsSync(join(home, id))); }
    assert.equal((await api('/api/runs/' + ids[1][0], 'GET', undefined, owner)).status, 404);
  });
});
