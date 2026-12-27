import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db, idPattern, RequestError } from "./runs";
import { currentStudio, isHosted, mainStudio, within } from "./studio-scope";
import type { Member, Role, Viewer } from "./account-types";

export type Access = "public" | "member" | "owner";
type StoredMember = { id: string; login: string; name: string; role: Role; password_hash: string | null; created_at: number; last_login_at: number | null };
export const studioCookie = "pippali_studio";
const sessionCookie = "pippali_session", sessionDays = 30, linkDays = 7, day = 86_400_000;
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

// 没有任何账户时保持免登录，第一个负责人账户创建后全站需要登录
export const accountsEnabled = () => !!db().prepare("SELECT 1 FROM members LIMIT 1").get();

function derive(password: string, salt: string) {
  return new Promise<Buffer>((done, fail) => scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? fail(error) : done(key)));
}
async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
async function matches(password: string, stored: string | null) {
  const [salt, key] = (stored || "00:" + "00".repeat(64)).split(":");
  const equal = timingSafeEqual(await derive(password, salt), Buffer.from(key, "hex"));
  return equal && !!stored;
}
function readPassword(value: unknown) {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) throw new RequestError("密码至少 8 位");
  return value;
}
export function readName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 40 || /[\x00-\x1f]/.test(value)) throw new RequestError("请填写名字，最多 40 字");
  return value.trim();
}
function readLogin(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._@+-]{1,63}$/.test(value.trim())) throw new RequestError("登录名用 2–64 位字母、数字或邮箱");
  return value.trim();
}
export function readRole(value: unknown): Role {
  if (value !== "owner" && value !== "member") throw new RequestError("角色无效");
  return value;
}
export async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > 16_000) throw new RequestError("请求内容过大", 413);
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("请求格式无效");
  return body as Record<string, unknown>;
}
const byLogin = (login: string) => db().prepare("SELECT * FROM members WHERE login = ?").get(login) as StoredMember | undefined;
function byId(id: string) {
  const member = idPattern.test(id) ? db().prepare("SELECT * FROM members WHERE id = ?").get(id) as StoredMember | undefined : undefined;
  if (!member) throw new RequestError("成员不存在", 404);
  return member;
}

// 连续输错 5 次后等 1 分钟；只记在内存里，重启即清空
const failures = new Map<string, { count: number; until: number }>();
async function verify(login: string, password: unknown, stored: string | null) {
  const key = currentStudio() + ":" + login.toLowerCase(), record = failures.get(key);
  if (record && record.until > Date.now()) throw new RequestError("输错次数太多，请 1 分钟后再试", 429);
  if (failures.size > 5000) failures.clear();
  // 先记一次失败再核对，避免同时发出大量请求绕过次数限制
  const count = (record?.count || 0) + 1;
  failures.set(key, { count: count >= 5 ? 0 : count, until: count >= 5 ? Date.now() + 60_000 : 0 });
  const right = typeof password === "string" && password.length <= 200 && await matches(password, stored);
  if (right) failures.delete(key);
  return right;
}

async function openSession(memberId: string, secure: boolean) {
  const token = newToken(), now = Date.now();
  db().prepare("DELETE FROM member_sessions WHERE expires_at < ?").run(now);
  db().prepare("INSERT INTO member_sessions(token_hash,member_id,created_at,expires_at) VALUES(?,?,?,?)").run(digest(token), memberId, now, now + sessionDays * day);
  db().prepare("UPDATE members SET last_login_at = ? WHERE id = ?").run(now, memberId);
  (await cookies()).set(sessionCookie, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: sessionDays * 86_400 });
  (await cookies()).set(studioCookie, currentStudio(), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 365 * 86_400 });
}
export const enterAs = (request: Request, memberId: string) => openSession(memberId, isSecure(request));
export const isSecure = (request: Request) => (request.headers.get("x-forwarded-proto") || new URL(request.url).protocol).startsWith("https");

// 只有登录凭据在那个工作室里有效时才进入它，否则一律回到主工作室
export async function resolveStudio() {
  const store = await cookies(), studio = store.get(studioCookie)?.value, token = store.get(sessionCookie)?.value;
  if (!studio || studio === mainStudio || !token || !idPattern.test(studio) || !db(mainStudio).prepare("SELECT 1 FROM studios WHERE id = ?").get(studio)) return mainStudio;
  return within(studio, () => db().prepare("SELECT 1 FROM member_sessions WHERE token_hash = ? AND expires_at > ?").get(digest(token), Date.now())) ? studio : mainStudio;
}
export async function currentViewer(): Promise<Viewer | null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  const row = db().prepare("SELECT m.id,m.login,m.name,m.role,g.email AS google_email FROM member_sessions s JOIN members m ON m.id = s.member_id LEFT JOIN member_google g ON g.member_id = m.id WHERE s.token_hash = ? AND s.expires_at > ?").get(digest(token), Date.now());
  return row ? { ...row } as Viewer : null;
}
export async function requireAccess(access: Access) {
  if (access === "public" || !accountsEnabled()) return;
  const viewer = await currentViewer();
  if (!viewer) throw new RequestError("登录已失效，请刷新页面重新登录", 401);
  if (access === "owner" && viewer.role !== "owner") throw new RequestError("只有负责人可以修改这里", 403);
}
async function requireViewer() {
  const viewer = await currentViewer();
  if (!viewer) throw new RequestError("请先登录", 401);
  return viewer;
}

export async function createOwner(request: Request, body: Record<string, unknown>) {
  const name = readName(body.name), login = readLogin(body.login), hash = await hashPassword(readPassword(body.password)), id = randomUUID().replaceAll("-", "");
  const added = db().prepare("INSERT INTO members(id,login,name,role,password_hash,created_at) SELECT ?,?,?,'owner',?,? WHERE NOT EXISTS (SELECT 1 FROM members)").run(id, login, name, hash, Date.now());
  if (!added.changes) throw new RequestError("已经有账户了，请登录", 409);
  await openSession(id, isSecure(request));
}
export async function signIn(request: Request, body: Record<string, unknown>) {
  const login = typeof body.login === "string" ? body.login.trim().slice(0, 64) : "", member = byLogin(login);
  if (!await verify(login, body.password, member?.password_hash || null) || !member) throw new RequestError("登录名或密码不对", 401);
  await openSession(member.id, isSecure(request));
}
export async function closeSession() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (token) db().prepare("DELETE FROM member_sessions WHERE token_hash = ?").run(digest(token));
}
export async function signOut() { await closeSession(); (await cookies()).delete(sessionCookie); }
export async function updateAccount(request: Request, body: Record<string, unknown>) {
  const viewer = await requireViewer();
  if (body.name !== undefined) db().prepare("UPDATE members SET name = ? WHERE id = ?").run(readName(body.name), viewer.id);
  if (body.unlink_google === true) {
    if (!byId(viewer.id).password_hash) throw new RequestError("你还没有密码，解除后就登录不了。请先让负责人生成重设密码链接");
    db().prepare("DELETE FROM member_google WHERE member_id = ?").run(viewer.id);
  }
  if (body.password !== undefined) {
    const next = readPassword(body.password), member = byId(viewer.id);
    if (!await verify(member.login, body.current, member.password_hash)) throw new RequestError("当前密码不对");
    await setPassword(request, viewer.id, next);
  }
}
export type GoogleIdentity = { sub: string; email: string };
export const memberForGoogle = (sub: string) => db().prepare("SELECT member_id FROM member_google WHERE sub = ?").get(sub)?.member_id as string | undefined;
export async function linkGoogle({ sub, email }: GoogleIdentity) {
  if (isHosted()) throw new RequestError("这个工作室只能用创建或加入时的 Google 账号登录", 403);
  const viewer = await requireViewer(), used = memberForGoogle(sub);
  if (used && used !== viewer.id) throw new RequestError("这个 Google 账号已经绑定了另一位成员", 409);
  db().prepare("INSERT INTO member_google(member_id,sub,email,created_at) VALUES(?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET sub=excluded.sub,email=excluded.email").run(viewer.id, sub, email, Date.now());
}
function bindGoogle(id: string, { sub, email }: GoogleIdentity) {
  db().prepare("INSERT INTO member_google(member_id,sub,email,created_at) VALUES(?,?,?,?)").run(id, sub, email, Date.now());
  db().prepare("DELETE FROM member_links WHERE member_id = ?").run(id);
}
// 负责人用这个邮箱当登录名添加过、还没绑过 Google 的成员
function memberByEmail(email: string) {
  const member = byLogin(email);
  return member && !db().prepare("SELECT 1 FROM member_google WHERE member_id = ?").get(member.id) ? member : undefined;
}
// 只认已绑定的 Google 账号，或负责人用邮箱添加过的成员；其他人返回空，由调用方引导去加入或创建工作室
export function matchGoogle(identity: GoogleIdentity) {
  let id = memberForGoogle(identity.sub);
  if (!id) { id = memberByEmail(identity.email)?.id; if (id) bindGoogle(id, identity); }
  return id;
}
export function admit(guest: GoogleIdentity & { name: string }, role: Role) {
  if (memberForGoogle(guest.sub)) return;
  let id = memberByEmail(guest.email)?.id;
  if (!id) {
    if (byLogin(guest.email)) throw new RequestError("这个邮箱已经有成员在用，并绑定了别的 Google 账号", 409);
    id = randomUUID().replaceAll("-", "");
    db().prepare("INSERT INTO members(id,login,name,role,created_at) VALUES(?,?,?,?,?)").run(id, readLogin(guest.email), guest.name, role, Date.now());
  }
  bindGoogle(id, guest);
}
// 改密码后，其他设备上的登录和没用过的登录链接全部失效
async function setPassword(request: Request, id: string, password: string) {
  db().prepare("UPDATE members SET password_hash = ? WHERE id = ?").run(await hashPassword(password), id);
  db().prepare("DELETE FROM member_sessions WHERE member_id = ?").run(id);
  db().prepare("DELETE FROM member_links WHERE member_id = ?").run(id);
  await openSession(id, isSecure(request));
}

export function listMembers(): Member[] {
  return db().prepare("SELECT id,login,name,role,m.created_at,last_login_at,g.email AS google_email,(password_hash IS NOT NULL OR g.sub IS NOT NULL) AS joined FROM members m LEFT JOIN member_google g ON g.member_id = m.id ORDER BY role = 'owner' DESC, m.created_at, id").all()
    .map((row) => ({ ...row, joined: !!row.joined }) as Member);
}
export function createLink(id: string) {
  if (isHosted()) throw new RequestError("请用邀请码添加成员", 403);
  const member = byId(id), token = newToken();
  db().prepare("INSERT OR REPLACE INTO member_links(token_hash,member_id,expires_at) VALUES(?,?,?)").run(digest(token), member.id, Date.now() + linkDays * day);
  return { path: "/join#" + token, name: member.name };
}
export function addMember(body: Record<string, unknown>) {
  if (isHosted()) throw new RequestError("请用邀请码添加成员", 403);
  if (!accountsEnabled()) throw new RequestError("请先创建负责人账户");
  const name = readName(body.name), login = readLogin(body.login), role = readRole(body.role), id = randomUUID().replaceAll("-", "");
  if (byLogin(login)) throw new RequestError("这个登录名已经有人用了", 409);
  db().prepare("INSERT INTO members(id,login,name,role,created_at) VALUES(?,?,?,?,?)").run(id, login, name, role, Date.now());
  return createLink(id);
}
function keepOwner(id: string) {
  if (!db().prepare("SELECT 1 FROM members WHERE role = 'owner' AND (password_hash IS NOT NULL OR id IN (SELECT member_id FROM member_google)) AND id != ?").get(id)) throw new RequestError("至少要保留一位能登录的负责人");
}
export function changeRole(id: string, value: unknown) {
  const member = byId(id), role = readRole(value);
  if (member.role === "owner" && role === "member") keepOwner(id);
  db().prepare("UPDATE members SET role = ? WHERE id = ?").run(role, id);
}
export function removeMember(id: string) {
  if (byId(id).role === "owner") keepOwner(id);
  db().prepare("DELETE FROM member_sessions WHERE member_id = ?").run(id);
  db().prepare("DELETE FROM member_links WHERE member_id = ?").run(id);
  db().prepare("DELETE FROM member_google WHERE member_id = ?").run(id);
  db().prepare("DELETE FROM members WHERE id = ?").run(id);
}

export async function join(request: Request, body: Record<string, unknown>) {
  const row = typeof body.token === "string" && body.token.length < 100 ? db().prepare("SELECT m.id,m.name,m.login FROM member_links l JOIN members m ON m.id = l.member_id WHERE l.token_hash = ? AND l.expires_at > ?").get(digest(body.token), Date.now()) : undefined;
  if (!row) throw new RequestError("链接已失效，请让负责人重新生成一个", 404);
  if (body.password === undefined) return { name: row.name, login: row.login };
  const password = readPassword(body.password);
  // 先作废链接再写密码，同一个链接只能用一次
  if (!db().prepare("DELETE FROM member_links WHERE token_hash = ?").run(digest(body.token as string)).changes) throw new RequestError("链接已经用过了", 409);
  await setPassword(request, row.id as string, password);
  return { name: row.name, login: row.login };
}
