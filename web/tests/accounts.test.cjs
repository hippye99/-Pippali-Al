const { test } = require('node:test'), assert = require('node:assert/strict'), { spawn, spawnSync } = require('node:child_process'), { once } = require('node:events'), { createServer } = require('node:http');
const { mkdtempSync, rmSync, readFileSync, readdirSync } = require('node:fs'), { tmpdir } = require('node:os'), { join, resolve, dirname } = require('node:path'), { DatabaseSync } = require('node:sqlite');
const pause = ms => new Promise(done => setTimeout(done, ms));
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1kAAAAASUVORK5CYII=', 'base64');
// 不需要登录就能访问的接口只有这些；新增接口默认必须登录
const open = ['/api/session', '/api/session/google', '/api/join', '/api/account/setup', '/api/brand/[slot]', '/api/integrations/mcp', '/api/community/enter'];

test('studio branding, accounts, roles and the sign-in gate', { timeout: 120000 }, async t => {
  const web = resolve(__dirname, '..'), directory = mkdtempSync(join(tmpdir(), 'pippali-accounts-')), probe = createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done)); const port = probe.address().port; await new Promise(done => probe.close(done));
  const base = 'http://127.0.0.1:' + port, server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: web, env: { ...process.env, PIPPALI_DATA_DIR: directory, PIPPALI_MCP_TOKEN: 'x'.repeat(40) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; server.stdout.on('data', chunk => logs += chunk); server.stderr.on('data', chunk => logs += chunk);
  t.after(async () => { if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill('SIGTERM'); const timer = setTimeout(() => server.kill('SIGKILL'), 3000); await closed; clearTimeout(timer); } rmSync(directory, { recursive: true, force: true }); });
  async function api(path, method = 'GET', body, cookie) {
    const form = body instanceof FormData, response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: form ? body : JSON.stringify(body) } : {}) });
    const text = await response.text(), set = response.headers.getSetCookie()[0]; let value = text; try { value = JSON.parse(text); } catch {}
    return { status: response.status, body: value, headers: response.headers, set, cookie: set?.split(';')[0] };
  }
  for (let i = 0; ; i++) { try { if ((await api('/api/settings')).status === 200) break; } catch {} if (i > 150 || server.exitCode !== null) throw Error(logs); await pause(50); }
  const image = (bytes, name) => { const form = new FormData(); form.set('file', new File([bytes], name)); return form; };
  let owner, member, memberId;

  await t.test('branding changes the pages and falls back to the studio name', async () => {
    assert.match((await api('/')).body, /logo-full\.png/);
    assert.equal((await api('/api/settings', 'PATCH', { name: ' ' })).status, 400);
    const renamed = (await api('/api/settings', 'PATCH', { name: '<青禾>影像' })).body; assert.equal(renamed.logo, null);
    const letter = await api('/api/brand/mark'); assert.equal(letter.headers.get('content-type'), 'image/svg+xml'); assert.match(letter.body, />&#60;</);
    assert.equal((await api('/api/settings/brand/logo', 'PUT', image('hello', 'a.png'))).status, 400);
    assert.equal((await api('/api/settings/brand/logo', 'PUT', image(Buffer.alloc(2 * 1024 * 1024 + 1), 'a.png'))).status, 413);
    assert.equal((await api('/api/settings/brand/other', 'PUT', image(png, 'a.png'))).status, 404);
    const first = (await api('/api/settings/brand/logo', 'PUT', image(png, 'a.png'))).body; assert.match(first.logo, /^\/api\/brand\/logo\?v=[0-9a-f]{16}$/); assert.equal(first.logoDark, first.logo);
    const svg = (await api('/api/settings/brand/logo', 'PUT', image('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'a.svg'))).body, served = await api(svg.logo);
    assert.match(served.headers.get('content-security-policy'), /default-src 'none'.*sandbox/); assert.equal(served.headers.get('x-content-type-options'), 'nosniff'); assert.equal(readdirSync(join(directory, 'brand')).length, 1);
    const page = (await api('/projects')).body; assert.ok(page.includes(svg.logo)); assert.match(page, /<title>项目管理 · &lt;青禾&gt;影像<\/title>/); assert.ok(!page.includes('logo-full.png'));
    assert.equal((await api('/api/settings/brand/logo', 'DELETE')).body.logo, null); assert.equal(readdirSync(join(directory, 'brand')).length, 0);
  });

  await t.test('studio defaults are validated and the connections page lives in settings', async () => {
    const first = (await api('/api/settings')).body.defaults; assert.equal(first.ratio, '16:9'); assert.equal(first.script_seconds, 30);
    const service = (await api('/api/connections', 'POST', { kind: 'api_key', name: '默认文本', base_url: 'http://127.0.0.1:1/v1', model: 'writer', api_key: 'test-key-0000' })).body;
    const saved = (await api('/api/settings', 'PATCH', { defaults: { ratio: '9:16', script_seconds: 15, text_connection: service.id } })).body; assert.equal(saved.defaults.ratio, '9:16'); assert.equal(saved.defaults.text_connection, service.id); assert.equal(saved.defaults.resolution, '720p');
    for (const bad of [{ ratio: '4:3' }, { resolution: '4k' }, { script_seconds: 4 }, { script_seconds: 5.5 }, { board_shots: 13 }, { script_style: ' ' }, { video_connection: service.id }, { text_connection: 'missing' }, { text_connection: 1 }, { other: 1 }, [], null]) assert.equal((await api('/api/settings', 'PATCH', { defaults: bad })).status, 400, JSON.stringify(bad));
    assert.deepEqual((await api('/api/settings')).body.defaults, saved.defaults);
    const system = (await api('/api/settings/system')).body; assert.equal(system.directory, directory); assert.ok(system.sizes.database > 0); assert.deepEqual(system.mcp, { ready: true, imports: 0, last_import_at: null });
    const moved = await fetch(base + '/connections', { redirect: 'manual' }); assert.equal(moved.status, 307); assert.ok(moved.headers.get('location').endsWith('/settings/models'));
    for (const name of ['', '/members', '/defaults', '/models', '/comfyui', '/mcp', '/account', '/appearance', '/storage']) assert.equal((await api('/settings' + name)).status, 200, name);
    assert.equal((await api('/settings/toString')).status, 404);
  });

  await t.test('creating the owner closes every page and API to anonymous visitors', async () => {
    assert.equal((await api('/api/members', 'POST', { name: '甲', login: 'a1', role: 'member' })).status, 400);
    assert.equal((await api('/api/account/setup', 'POST', { name: '负责人', login: 'boss', password: 'short' })).status, 400);
    const created = await api('/api/account/setup', 'POST', { name: '负责人', login: 'boss', password: 'test-password-1' }); assert.equal(created.status, 201); owner = created.cookie; assert.match(created.set, /HttpOnly/i); assert.match(created.set, /SameSite=lax/i);
    assert.equal((await api('/api/account/setup', 'POST', { name: '乙', login: 'other', password: 'test-password-1' })).status, 409);
    const folder = join(web, 'app/api'), files = readdirSync(folder, { recursive: true }).filter(file => file.endsWith('route.ts')); assert.ok(files.length > 60); let checked = 0;
    for (const file of files) {
      const route = '/api/' + dirname(file); if (open.includes(route)) continue;
      for (const [, method] of readFileSync(join(folder, file), 'utf8').matchAll(/export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\b/g)) {
        const result = await api(route.replace(/\[[^\]]+\]/g, '0'.repeat(32)), method, method === 'GET' || method === 'DELETE' ? undefined : {}); assert.equal(result.status, 401, method + ' ' + route + ' → ' + result.status); checked++;
      }
    }
    assert.ok(checked > 80, 'checked ' + checked);
    const page = (await api('/projects')).body; assert.ok(!page.includes('studio-masthead')); assert.equal((await api('/api/projects', 'GET', undefined, owner)).status, 200); assert.ok((await api('/projects', 'GET', undefined, owner)).body.includes('studio-masthead'));
    assert.equal((await api('/api/projects', 'GET', undefined, 'pippali_session=forged')).status, 401);
  });

  await t.test('members join through a single-use link and cannot manage the studio', async () => {
    assert.equal((await api('/api/members', 'POST', { name: '乙', login: 'BOSS', role: 'member' }, owner)).status, 409);
    const added = await api('/api/members', 'POST', { name: '小禾', login: 'xiaohe@example.com', role: 'member' }, owner), token = added.body.path.split('#')[1]; assert.equal(added.status, 201);
    assert.equal((await api('/api/session', 'POST', { login: 'xiaohe@example.com', password: '' })).status, 401);
    assert.deepEqual((await api('/api/join', 'POST', { token })).body, { name: '小禾', login: 'xiaohe@example.com' });
    assert.equal((await api('/api/join', 'POST', { token, password: 'short' })).status, 400);
    const joined = await api('/api/join', 'POST', { token, password: 'test-password-2' }); assert.equal(joined.status, 200); member = joined.cookie;
    assert.equal((await api('/api/join', 'POST', { token, password: 'test-password-3' })).status, 404); assert.equal((await api('/api/join', 'POST', {})).status, 404);
    const list = (await api('/api/members', 'GET', undefined, member)).body.members; assert.equal(list.length, 2); assert.ok(list.every(item => !('password_hash' in item))); memberId = list.find(item => item.role === 'member').id;
    assert.equal((await api('/api/projects', 'POST', { name: '成员建的项目', kind: 'video', description: '' }, member)).status, 201);
    for (const [path, method, body] of [['/api/settings', 'PATCH', { name: '改名' }], ['/api/settings', 'PATCH', { defaults: { ratio: '1:1' } }], ['/api/settings/system', 'GET'], ['/api/settings/brand/logo', 'PUT', image(png, 'a.png')], ['/api/settings/brand/logo', 'DELETE'], ['/api/members', 'POST', { name: '丙', login: 'third', role: 'owner' }], ['/api/members/' + memberId, 'PATCH', { role: 'owner' }], ['/api/members/' + memberId, 'DELETE'], ['/api/members/' + memberId + '/link', 'POST'], ['/api/connections', 'POST', {}], ['/api/connections/' + memberId, 'PATCH', {}], ['/api/connections/' + memberId + '/check', 'POST']]) assert.equal((await api(path, method, body, member)).status, 403, method + ' ' + path);
  });

  await t.test('password changes, removal and the last owner are protected', async () => {
    const second = await api('/api/session', 'POST', { login: 'XiaoHe@example.com', password: 'test-password-2' }); assert.equal(second.status, 200);
    assert.equal((await api('/api/account', 'PATCH', { current: 'wrong', password: 'test-password-4' }, member)).status, 400);
    const changed = await api('/api/account', 'PATCH', { current: 'test-password-2', password: 'test-password-4' }, member); assert.equal(changed.status, 200);
    assert.equal((await api('/api/projects', 'GET', undefined, second.cookie)).status, 401); assert.equal((await api('/api/projects', 'GET', undefined, member)).status, 401); member = changed.cookie; assert.equal((await api('/api/projects', 'GET', undefined, member)).status, 200);
    const bossId = (await api('/api/members', 'GET', undefined, owner)).body.members.find(item => item.login === 'boss').id;
    assert.equal((await api('/api/members/' + bossId, 'PATCH', { role: 'member' }, owner)).status, 400); assert.equal((await api('/api/members/' + bossId, 'DELETE', undefined, owner)).status, 400);
    assert.equal((await api('/api/members/' + memberId, 'DELETE', undefined, owner)).status, 200); assert.equal((await api('/api/projects', 'GET', undefined, member)).status, 401);
    const signed = await api('/api/session', 'POST', { login: 'boss', password: 'test-password-1' }); await api('/api/session', 'DELETE', undefined, signed.cookie); assert.equal((await api('/api/projects', 'GET', undefined, signed.cookie)).status, 401);
    const stored = new DatabaseSync(join(directory, 'runs.sqlite')), row = stored.prepare('SELECT password_hash FROM members').get(); stored.close(); assert.match(row.password_hash, /^[0-9a-f]{32}:[0-9a-f]{128}$/);
  });

  await t.test('repeated wrong passwords pause the login and the server script recovers access', async () => {
    const tries = await Promise.all(Array.from({ length: 8 }, () => api('/api/session', 'POST', { login: 'boss', password: 'nope-nope' }))); assert.ok(tries.some(item => item.status === 429)); assert.ok(tries.every(item => [401, 429].includes(item.status)));
    assert.equal((await api('/api/session', 'POST', { login: 'boss', password: 'test-password-1' })).status, 429);
    const run = (...args) => spawnSync(process.execPath, [join(web, 'scripts/login-link.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, PIPPALI_DATA_DIR: directory, PIPPALI_URL: base } });
    assert.match(run().stdout, /boss\t负责人\t负责人/); assert.equal(run('nobody').status, 1);
    const token = run('boss').stdout.match(/#(\S+)/)[1], back = await api('/api/join', 'POST', { token, password: 'test-password-5' }); assert.equal(back.status, 200); assert.equal((await api('/api/settings', 'PATCH', { name: 'Pippali Studio' }, back.cookie)).status, 200);
    assert.equal((await api('/api/projects', 'GET', undefined, owner)).status, 401);
  });
});
