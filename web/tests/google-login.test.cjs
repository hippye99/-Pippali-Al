const { test } = require('node:test'), assert = require('node:assert/strict'), { spawn } = require('node:child_process'), { once } = require('node:events'), { createServer } = require('node:http');
const { mkdtempSync, rmSync } = require('node:fs'), { tmpdir } = require('node:os'), { join, resolve } = require('node:path'), { generateKeyPairSync, sign } = require('node:crypto');
const pause = ms => new Promise(done => setTimeout(done, ms));

// 用本机生成的密钥冒充 Google 的签名密钥，全程不访问外网
test('Google sign-in: verification, linking and who may enter', { timeout: 120000 }, async t => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 }), stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const certs = createServer((_, response) => { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'one', alg: 'RS256', use: 'sig' }] })); });
  await new Promise(done => certs.listen(0, '127.0.0.1', done)); const certsUrl = 'http://127.0.0.1:' + certs.address().port;
  const web = resolve(__dirname, '..'), directory = mkdtempSync(join(tmpdir(), 'pippali-google-')), probe = createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done)); const port = probe.address().port; await new Promise(done => probe.close(done));
  const base = 'http://127.0.0.1:' + port, server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: web, env: { ...process.env, PIPPALI_DATA_DIR: directory, PIPPALI_GOOGLE_CERTS_URL: certsUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; server.stdout.on('data', chunk => logs += chunk); server.stderr.on('data', chunk => logs += chunk);
  t.after(async () => { certs.close(); if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill('SIGTERM'); const timer = setTimeout(() => server.kill('SIGKILL'), 3000); await closed; clearTimeout(timer); } rmSync(directory, { recursive: true, force: true }); });
  async function api(path, method = 'GET', body, cookie) {
    const response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text(), set = response.headers.getSetCookie(); let value = text; try { value = JSON.parse(text); } catch {}
    const pick = name => set.find(item => item.startsWith(name + '=') && !item.startsWith(name + '=;'))?.split(';')[0];
    return { status: response.status, body: value, set, session: pick('pippali_session'), state: pick('pippali_google'), guest: pick('pippali_guest') };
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
  let owner;

  await t.test('setting the client id is validated and limited to owners', async () => {
    assert.equal((await api('/api/session/google', 'POST', { mode: 'login' })).status, 400);
    for (const bad of ['abc', 'https://' + clientId, clientId + '/x', 5, null]) assert.equal((await api('/api/settings', 'PATCH', { google_client_id: bad })).status, 400, String(bad));
    owner = (await api('/api/account/setup', 'POST', { name: '负责人', login: 'boss', password: 'test-password-1' })).session;
    assert.equal((await api('/api/settings', 'PATCH', { google_client_id: clientId })).status, 401);
    assert.equal((await api('/api/settings', 'PATCH', { google_client_id: clientId }, owner)).body.googleClientId, clientId);
    const page = (await api('/projects')).body; assert.match(page, /用 Google 登录/); assert.equal((await api('/login/google')).status, 200);
    const begin = await api('/api/session/google', 'POST', { mode: 'login' }), raw = begin.set.find(item => item.startsWith('pippali_google=')); assert.match(raw, /HttpOnly/i); assert.match(raw, /SameSite=lax/i); assert.ok(!begin.body.nonce.includes(begin.body.state));
    assert.equal((await api('/api/session/google', 'POST', { mode: 'link' })).status, 401); assert.equal((await api('/api/session/google', 'POST', { mode: 'other' })).status, 400);
  });

  await t.test('an unknown Google account cannot enter and creates nothing', async () => {
    const result = await google('login'); assert.equal(result.status, 200); assert.equal(result.body.mode, 'guest'); assert.equal(result.session, undefined);
    assert.match(result.set.find(item => item.startsWith('pippali_guest=')), /HttpOnly/i); assert.equal((await api('/api/guest')).status, 401);
    assert.deepEqual((await api('/api/guest', 'GET', undefined, result.guest)).body, { email: 'boss@gmail.com', signed_in: false, free_studio: null, text_model: false });
    for (const path of ['/api/projects', '/api/members', '/api/invite']) assert.equal((await api(path, 'GET', undefined, result.guest)).status, 401, path);
    assert.equal((await api('/api/members', 'GET', undefined, owner)).body.members.length, 1);
  });

  await t.test('linking lets the same person sign in with Google', async () => {
    assert.equal((await google('link', {}, { cookie: owner })).status, 200);
    assert.equal((await api('/api/members', 'GET', undefined, owner)).body.members[0].google_email, 'boss@gmail.com');
    const back = await google('login', { email: 'renamed@gmail.com' }); assert.equal(back.status, 200); assert.ok(back.session); assert.equal((await api('/api/projects', 'GET', undefined, back.session)).status, 200);
    assert.equal((await back.again()).status, 400);
  });

  await t.test('forged, stale or mismatched identities are rejected', async () => {
    const past = Math.floor(Date.now() / 1000) - 7200;
    for (const [claims, options] of [[{ aud: '999999999999-zzzzzzzzzzzzzzzz.apps.googleusercontent.com' }], [{ iss: 'https://evil.example' }], [{ nonce: 'other' }], [{ exp: past }], [{ iat: past + 14400 }], [{ sub: '' }], [{}, { key: stranger.privateKey }], [{}, { header: { alg: 'none' } }], [{}, { header: { alg: 'HS256' } }], [{}, { header: { kid: 'two' } }], [{}, { change: () => ({ token: 'a.b.c' }) }], [{}, { change: () => ({ token: 1 }) }]]) {
      const result = await google('login', claims, options); assert.equal(result.status, 401, JSON.stringify([claims, options?.header])); assert.equal(result.session, undefined);
    }
    assert.equal((await google('login', { email_verified: false })).status, 403);
    assert.equal((await google('login', {}, { change: () => ({ state: 'login.other' }) })).status, 400);
    // 没有发起过登录的浏览器，拿着别人的 token 也进不来
    const begin = await api('/api/session/google', 'POST', { mode: 'login' }); assert.equal((await api('/api/session/google', 'PUT', { state: begin.body.state, token: token(begin.body.nonce) })).status, 400);
    const turned = begin.body.state.replace('login.', 'link.'); assert.equal((await api('/api/session/google', 'PUT', { state: turned, token: token(begin.body.nonce) }, begin.state)).status, 400);
  });

  await t.test('a member added by email enters directly; accounts cannot be shared', async () => {
    const added = await api('/api/members', 'POST', { name: '小禾', login: 'Xiaohe@gmail.com', role: 'member' }, owner); assert.equal(added.status, 201);
    const first = await google('login', { sub: 'g-2', email: 'xiaohe@gmail.com' }); assert.equal(first.status, 200);
    assert.equal((await api('/api/join', 'POST', { token: added.body.path.split('#')[1] })).status, 404);
    const people = (await api('/api/members', 'GET', undefined, owner)).body.members, helper = people.find(item => item.role === 'member'); assert.equal(helper.joined, true);
    const clash = await google('login', { sub: 'g-3', email: 'xiaohe@gmail.com' }); assert.equal(clash.body.mode, 'guest'); assert.equal(clash.session, undefined);
    const { code } = (await api('/api/invite', 'POST', undefined, owner)).body; assert.equal((await api('/api/guest', 'POST', { action: 'join', code }, clash.guest)).status, 409);
    assert.equal((await api('/api/invite', 'GET', undefined, first.session)).status, 403);
    assert.equal((await google('link', { sub: 'g-1' }, { cookie: first.session })).status, 409);
    assert.equal((await api('/api/account', 'PATCH', { unlink_google: true }, first.session)).status, 400);
    assert.equal((await api('/api/settings', 'PATCH', { google_client_id: '' }, first.session)).status, 403);
    assert.equal((await api('/api/members/' + helper.id, 'DELETE', undefined, owner)).status, 200); assert.equal((await api('/api/projects', 'GET', undefined, first.session)).status, 401); const gone = await google('login', { sub: 'g-2', email: 'xiaohe@gmail.com' }); assert.equal(gone.body.mode, 'guest'); assert.equal(gone.session, undefined);
  });

  await t.test('someone with a password account can link from the welcome page', async () => {
    await api('/api/account', 'PATCH', { unlink_google: true }, owner); const { guest } = await google('login');
    assert.equal((await api('/api/guest', 'PUT', {}, guest)).status, 401);
    const session = (await api('/api/session', 'POST', { login: 'boss', password: 'test-password-1' })).session; assert.equal((await api('/api/guest', 'PUT', {}, [session, guest].join('; '))).status, 200);
    assert.ok((await google('login')).session); assert.equal((await api('/api/guest', 'GET', undefined, guest)).status, 401);
  });

  await t.test('unlinking and turning Google off leave the password working', async () => {
    assert.equal((await api('/api/account', 'PATCH', { unlink_google: true }, owner)).status, 200); assert.equal((await google('login')).session, undefined);
    assert.equal((await api('/api/settings', 'PATCH', { google_client_id: '' }, owner)).body.googleClientId, ''); assert.equal((await api('/api/session/google', 'POST', { mode: 'login' })).status, 400);
    assert.ok(!(await api('/projects')).body.includes('用 Google 登录')); assert.equal((await api('/api/session', 'POST', { login: 'boss', password: 'test-password-1' })).status, 200);
  });
});
