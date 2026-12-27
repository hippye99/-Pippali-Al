const { test } = require('node:test'), assert = require('node:assert/strict'), { spawn } = require('node:child_process'), { once } = require('node:events'), { createServer } = require('node:http');
const { mkdtempSync, rmSync } = require('node:fs'), { tmpdir } = require('node:os'), { join, resolve } = require('node:path'), { DatabaseSync } = require('node:sqlite'), { randomUUID } = require('node:crypto');
const pause = ms => new Promise(done => setTimeout(done, ms)), uuid = () => randomUUID().replaceAll('-', '');

test('community page: open to read, invite code to submit, admin to manage', { timeout: 120000 }, async t => {
  const web = resolve(__dirname, '..'), directory = mkdtempSync(join(tmpdir(), 'pippali-community-')), probe = createServer();
  await new Promise(done => probe.listen(0, '127.0.0.1', done)); const port = probe.address().port; await new Promise(done => probe.close(done));
  const base = 'http://127.0.0.1:' + port, server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: web, env: { ...process.env, PIPPALI_DATA_DIR: directory }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '', database; server.stdout.on('data', chunk => logs += chunk); server.stderr.on('data', chunk => logs += chunk);
  t.after(async () => { database?.close(); if (server.exitCode === null) { const closed = once(server, 'exit'); server.kill('SIGTERM'); const timer = setTimeout(() => server.kill('SIGKILL'), 3000); await closed; clearTimeout(timer); } rmSync(directory, { recursive: true, force: true }); });
  async function api(path, method = 'GET', body, cookie, origin = base) {
    const response = await fetch(base + path, { method, redirect: 'manual', headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text(); let value = text; try { value = JSON.parse(text); } catch {}
    return { status: response.status, body: value, cookie: response.headers.getSetCookie().map(item => item.split(';')[0]).join('; ') };
  }
  for (let i = 0; ; i++) { try { if ((await api('/api/settings')).status === 200) break; } catch {} if (i > 150 || server.exitCode !== null) throw Error(logs); await pause(50); }
  const owner = (await api('/api/account/setup', 'POST', { name: '老板', login: 'boss', password: 'test-password-1' })).cookie;
  async function person(login, role) {
    const link = (await api('/api/members', 'POST', { name: login, login, role }, owner)).body, path = link.path || link.link?.path; assert.ok(path, JSON.stringify(link));
    return (await api('/api/join', 'POST', { token: path.split('#')[1], password: 'test-password-1' })).cookie;
  }
  const member = await person('helper', 'member'), partner = await person('partner', 'owner');
  const manage = (action, body = {}, cookie = owner) => api('/api/community/manage', 'POST', { action, ...body }, cookie), data = async () => (await api('/api/community/manage', 'GET', undefined, owner)).body;
  const idea = (extra = {}) => ({ request_key: uuid(), name: '小明', title: '会走路的灯', body: '点灯引路', reference: '', part: 'together', contact: 'wx-secret-contact', ...extra }), enter = (code, cookie) => api('/api/community/enter', 'POST', { code }, cookie), submit = (body, cookie, origin) => api('/api/community/ideas', 'POST', body, cookie, origin);
  let code, game, fan;

  await t.test('nothing shows without a working invite code', async () => {
    game = (await manage('save_game', { title: '灯笼小径', summary: '点灯找路', stage: 'plan', visible: true })).body.id; assert.match(game, /^[0-9a-f]{32}$/);
    for (const path of ['/games', '/games/' + game]) { const page = await api(path); assert.equal(page.status, 200); assert.match(page.body, /games-gate/); assert.doesNotMatch(page.body, /灯笼小径|点灯找路|用 Google 登录|获取验证码/); }
    assert.equal((await manage('add_code', { uses: 0 })).status, 400); assert.equal((await manage('add_code', { note: '一群', uses: 2 })).status, 200);
    code = (await data()).codes[0].code; assert.match(code, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    assert.equal((await enter('AAAA-AAAA')).status, 404); assert.equal((await enter('')).status, 400); assert.equal((await api('/api/community/enter', 'POST', { code }, undefined, 'https://evil.example')).status, 403);
    const entered = await enter(code.toLowerCase()); assert.equal(entered.status, 200); fan = entered.cookie; assert.match(fan, /^pippali_games=/);
    // 同一台设备再填一次不多扣；只剩一个名额时同时进，只有一个能成
    assert.equal((await enter(code, fan)).status, 200); assert.equal((await data()).codes[0].used, 1);
    const burst = await Promise.all(Array.from({ length: 8 }, () => enter(code))); assert.equal(burst.filter(item => item.status === 200).length, 1); assert.equal((await data()).codes[0].used, 2);
    assert.match((await api('/games', 'GET', undefined, fan)).body, /灯笼小径/); assert.match((await api('/games', 'GET', undefined, 'pippali_games=made-up')).body, /games-gate/); assert.match((await api('/')).body, /获取验证码/);
  });

  await t.test('drafts stay hidden from people who entered', async () => {
    const draft = { title: '灯笼草稿', summary: '还没公开', stage: 'plan', visible: false }, id = (await manage('save_game', draft)).body.id;
    const page = (await api('/games', 'GET', undefined, fan)).body; assert.doesNotMatch(page, /灯笼草稿|games\/manage/); assert.equal((await api('/games/' + id, 'GET', undefined, fan)).status, 404); assert.match((await api('/games', 'GET', undefined, owner)).body, /灯笼草稿/);
    for (const bad of [{ title: '' }, { stage: 'done' }, { link: 'javascript:alert(1)' }, { title: '长'.repeat(61) }]) assert.equal((await manage('save_game', { ...draft, ...bad })).status, 400, JSON.stringify(bad));
    assert.equal((await manage('delete_game', { id })).status, 200);
  });

  await t.test('progress moves the project and shows on its page', async () => {
    assert.equal((await manage('add_update', { id: game, body: '第一关能玩了', stage: 'rough' })).status, 200);
    const page = (await api('/games/' + game, 'GET', undefined, fan)).body; assert.match(page, /第一关能玩了/); assert.match(page, /aria-current="step"[^>]*><strong>粗糙版/); assert.doesNotMatch(page, /发布进展|编辑项目/);
    const update = (await data()).games[0].updates[0]; assert.equal((await manage('delete_update', { id: update.id })).status, 200); assert.doesNotMatch((await api('/games/' + game, 'GET', undefined, fan)).body, /第一关能玩了/);
    assert.equal((await manage('add_update', { id: uuid(), body: 'x', stage: 'rough' })).status, 404);
  });

  await t.test('everyone inside can submit and read all ideas, but not contacts', async () => {
    assert.equal((await submit(idea())).status, 401); assert.equal((await submit(idea({ body: ' ' }), fan)).status, 400); assert.equal((await submit(idea({ part: 'boss' }), fan)).status, 400); assert.equal((await submit(idea(), fan, 'https://evil.example')).status, 403);
    const first = idea(); assert.equal((await submit(first, fan)).status, 201); assert.equal((await submit(first, fan)).status, 201); assert.equal((await data()).ideas.length, 1);
    const saved = (await data()).ideas[0]; assert.equal(saved.contact, 'wx-secret-contact'); assert.equal(saved.code, code);
    assert.equal((await manage('answer_idea', { id: saved.id, reply: '下周开做', status: 'taken', project_id: game })).status, 200);
    await manage('add_code', { uses: 5 }); const other = (await enter((await data()).codes.find(item => item.code !== code).code)).cookie, page = (await api('/games', 'GET', undefined, other)).body;
    for (const words of ['会走路的灯', '点灯引路', '下周开做', '已采用']) assert.ok(page.includes(words), words); assert.ok(!page.includes('wx-secret-contact')); assert.ok(!page.includes(code)); assert.ok(!page.includes(saved.code.replace('-', '')));
    assert.ok(page.includes('看项目进度')); await manage('save_game', { id: game, title: '灯笼小径', summary: '收回', stage: 'rough', visible: false }); assert.ok(!(await api('/games', 'GET', undefined, other)).body.includes('灯笼小径'));
    const made = await manage('save_game', { idea_id: saved.id, title: '新灯', summary: '从投稿来', stage: 'plan', visible: false }); assert.equal(made.body.data.ideas[0].project_id, made.body.id); assert.equal((await manage('delete_game', { id: made.body.id })).status, 200); assert.equal((await data()).ideas[0].project_id, null);
    // 停用邀请码，用它进来的人立刻看不到也投不了；重新启用后恢复
    await manage('toggle_code', { code, closed: true }); assert.match((await api('/games', 'GET', undefined, fan)).body, /games-gate/); assert.equal((await submit(idea(), fan)).status, 401); assert.equal((await enter(code)).status, 404);
    await manage('toggle_code', { code, closed: false }); assert.match((await api('/games', 'GET', undefined, fan)).body, /会走路的灯/); assert.equal((await submit(idea({ title: '管理员投的' }), owner)).status, 201);
  });

  await t.test('notices: pinned first, only for people who entered', async () => {
    assert.doesNotMatch((await api('/games', 'GET', undefined, fan)).body, /notices-title/);
    assert.equal((await manage('save_notice', { title: ' ' })).status, 400); assert.equal((await manage('save_notice', { title: '置顶公告', body: '试玩 https://example.com/play?a=1，欢迎来', pinned: true })).status, 200); assert.equal((await manage('save_notice', { title: '普通公告', body: '' })).status, 200);
    const page = (await api('/games', 'GET', undefined, fan)).body; assert.ok(page.indexOf('置顶公告') < page.indexOf('普通公告')); assert.match(page, /href="https:\/\/example\.com\/play\?a=1"/); assert.doesNotMatch((await api('/games')).body, /置顶公告/);
    const [top, plain] = (await data()).notices; assert.equal((await manage('save_notice', { id: top.id, title: '改过的', body: '', pinned: false })).status, 200);
    const changed = (await data()).notices.find(item => item.id === top.id); assert.equal(changed.title, '改过的'); assert.equal(changed.created_at, top.created_at);
    assert.equal((await manage('save_notice', { title: '粉丝发的' }, fan)).status, 401); assert.equal((await manage('delete_notice', { id: plain.id }, member)).status, 403);
    for (const { id } of [top, plain]) assert.equal((await manage('delete_notice', { id })).status, 200); assert.equal((await manage('delete_notice', { id: top.id })).status, 404);
  });

  await t.test('only the admin can manage', async () => {
    for (const [cookie, status] of [['', 401], [member, 403]]) { assert.equal((await api('/api/community/manage', 'GET', undefined, cookie)).status, status); assert.equal((await manage('delete_game', { id: game }, cookie)).status, status); }
    assert.match((await api('/games/manage')).body, /获取验证码/); assert.equal((await api('/games/manage', 'GET', undefined, member)).status, 404); assert.equal((await api('/games/manage', 'GET', undefined, owner)).status, 200);
    assert.equal((await api('/api/community/manage', 'GET', undefined, partner)).status, 200);
    // 指定管理员后，其他负责人也不能改
    database = new DatabaseSync(join(directory, 'runs.sqlite')); database.exec("PRAGMA busy_timeout = 5000; INSERT INTO community_admins SELECT id, 1 FROM members WHERE login = 'boss'");
    assert.equal((await api('/api/community/manage', 'GET', undefined, partner)).status, 403); assert.equal((await api('/api/community/manage', 'GET', undefined, owner)).status, 200);
    assert.equal((await manage('toString')).status, 400); assert.equal((await manage('add_code', { uses: 1 }, owner)).status, 200);
  });
});
