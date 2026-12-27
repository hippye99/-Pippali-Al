import { randomInt, randomUUID } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { cookies } from "next/headers";
import { accountsEnabled, admit, closeSession, currentViewer, digest, enterAs, isSecure, linkGoogle, memberForGoogle, newToken, type GoogleIdentity } from "./accounts";
import { defaultStudioName, type GuestStatus, type InviteInfo, type StudioPlace } from "./account-types";
import { plans } from "./plans";
import { dataDir, db, RequestError } from "./runs";
import { includedReady } from "./included-model";
import { currentStudio, isHosted, mainStudio, within } from "./studio-scope";

// 工作室名册、邀请码和“谁在哪些工作室”都记在主工作室的数据库里；其余数据各自独立
const registry = () => db(mainStudio);
const registered = (id: string) => id === mainStudio || !!registry().prepare("SELECT 1 FROM studios WHERE id = ?").get(id);
export function currentPlan() {
  if (!isHosted()) return null;
  const plan = registry().prepare("SELECT plan FROM studios WHERE id = ?").get(currentStudio())?.plan;
  return plans.find((item) => item.id === plan) || plans[0];
}
const nameOf = (id: string) => db(id).prepare("SELECT value FROM studio_settings WHERE key = 'name'").get()?.value as string | undefined || defaultStudioName;

export function rememberPlace(sub: string) { registry().prepare("INSERT INTO studio_places(sub,studio_id,last_at) VALUES(?,?,?) ON CONFLICT(sub,studio_id) DO UPDATE SET last_at=excluded.last_at").run(sub, currentStudio(), Date.now()); }
// 以各工作室自己的成员表为准，名册里过期的记录顺手清掉
function placesOf(sub: string) {
  const ids = registry().prepare("SELECT studio_id FROM studio_places WHERE sub = ? ORDER BY last_at DESC").all(sub).map((row) => row.studio_id as string);
  if (!ids.includes(mainStudio)) ids.push(mainStudio);
  return ids.filter((id) => {
    if (registered(id) && within(id, () => memberForGoogle(sub))) return true;
    registry().prepare("DELETE FROM studio_places WHERE sub = ? AND studio_id = ?").run(sub, id); return false;
  });
}
export const listPlaces = (sub: string): StudioPlace[] => placesOf(sub).map((id) => ({ id, name: nameOf(id), current: id === currentStudio(), plan: within(id, currentPlan)?.name ?? null }));
// 用 Google 登录后去哪个工作室：先去这台设备上次用的，再按最近使用排
export function findPlace(sub: string, preferred: string | undefined) { const ids = placesOf(sub); return preferred && ids.includes(preferred) ? preferred : ids[0]; }

// 通过了 Google 验证、但还没进入任何工作室的人
const guestCookie = "pippali_guest", guestPath = "/api/guest", days = 7;
export async function rememberGuest(request: Request, { sub, email }: GoogleIdentity) {
  const token = newToken(), now = Date.now();
  registry().prepare("DELETE FROM google_guests WHERE expires_at < ? OR sub = ?").run(now, sub);
  registry().prepare("INSERT INTO google_guests(token_hash,sub,email,expires_at) VALUES(?,?,?,?)").run(digest(token), sub, email, now + days * 86_400_000);
  (await cookies()).set(guestCookie, token, { httpOnly: true, sameSite: "lax", secure: isSecure(request), path: guestPath, maxAge: days * 86_400 });
}
async function cookieGuest() {
  const token = (await cookies()).get(guestCookie)?.value;
  return (token && registry().prepare("SELECT sub,email FROM google_guests WHERE token_hash = ? AND expires_at > ?").get(digest(token), Date.now())) as GoogleIdentity | undefined;
}
async function viewerIdentity() {
  const viewer = await currentViewer();
  return (viewer && db().prepare("SELECT sub,email FROM member_google WHERE member_id = ?").get(viewer.id)) as GoogleIdentity | undefined;
}
// 已登录的人以登录身份为准，避免用到同一浏览器里别人留下的访客身份
async function identity() {
  const found = await viewerIdentity() || await cookieGuest();
  if (!found) throw new RequestError("请重新用 Google 登录", 401);
  return { sub: found.sub, email: found.email };
}
async function forgetGuest(sub: string) { registry().prepare("DELETE FROM google_guests WHERE sub = ?").run(sub); (await cookies()).delete({ name: guestCookie, path: guestPath }); }
const ownFree = (sub: string) => registry().prepare("SELECT id FROM studios WHERE created_by = ? AND plan = 'free'").get(sub)?.id as string | undefined;

export async function guestStatus(): Promise<GuestStatus> {
  const { sub, email } = await identity();
  return { email, signed_in: !!await viewerIdentity(), free_studio: ownFree(sub) || null, text_model: includedReady() };
}
async function enter(request: Request, id: string, person: GoogleIdentity) {
  if (id !== mainStudio && !registered(id)) throw new RequestError("找不到这个工作室", 404);
  const member = within(id, () => memberForGoogle(person.sub));
  if (!member) throw new RequestError("你不在这个工作室里", 403);
  await closeSession();
  await within(id, async () => { await enterAs(request, member); rememberPlace(person.sub); });
  await forgetGuest(person.sub);
}
export async function enterStudio(request: Request, value: unknown) { await enter(request, typeof value === "string" ? value : "", await identity()); }

export async function createStudio(request: Request) {
  const person = await identity();
  if (!within(mainStudio, accountsEnabled)) throw new RequestError("请先在设置里启用登录");
  if (ownFree(person.sub)) throw new RequestError("你已经有一个免费工作室了", 409);
  const id = randomUUID().replaceAll("-", ""), owner = person.email.split("@")[0].slice(0, 20);
  within(id, () => {
    admit({ ...person, name: owner }, "owner");
    db().prepare("INSERT INTO studio_settings(key,value,updated_at) VALUES('name',?,?)").run(owner + "的工作室", Date.now());
  });
  // 数据库建好、负责人写进去之后才登记，中途失败不会留下进不去的工作室
  registry().prepare("INSERT INTO studios(id,plan,created_by,created_at) VALUES(?,'free',?,?)").run(id, person.sub, Date.now());
  await enter(request, id, person);
}

// 去掉容易看错的 0 O 1 I L
const letters = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const people = () => Number(db().prepare("SELECT COUNT(*) AS n FROM members").get()!.n);
export function inviteInfo(): InviteInfo {
  const code = registry().prepare("SELECT code FROM studio_invites WHERE studio_id = ?").get(currentStudio())?.code as string | undefined, plan = currentPlan();
  return { code: code ? code.slice(0, 4) + "-" + code.slice(4) : null, people: people(), limit: plan?.people ?? null, plan: plan?.name ?? null };
}
export function renewInvite() {
  if (!accountsEnabled()) throw new RequestError("请先创建负责人账户");
  if (currentPlan()?.people === 1) throw new RequestError("当前方案只能 1 个人使用", 403);
  const code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
  registry().prepare("INSERT INTO studio_invites(studio_id,code,created_at) VALUES(?,?,?) ON CONFLICT(studio_id) DO UPDATE SET code=excluded.code,created_at=excluded.created_at").run(currentStudio(), code, Date.now());
}
export function closeInvite() { registry().prepare("DELETE FROM studio_invites WHERE studio_id = ?").run(currentStudio()); }

// 同一个 Google 账号 10 分钟内最多填错 10 次；只记在内存里
const misses = new Map<string, { count: number; until: number }>();
export async function joinByCode(request: Request, value: unknown) {
  const person = await identity(), code = typeof value === "string" ? value.toUpperCase().replace(/[^0-9A-Z]/g, "") : "", now = Date.now();
  if (!code) throw new RequestError("请填写邀请码");
  let record = misses.get(person.sub); if (!record || record.until < now) record = { count: 0, until: now + 600_000 };
  if (record.count >= 10) throw new RequestError("填错次数太多，请 10 分钟后再试", 429);
  const id = code.length === 8 ? registry().prepare("SELECT studio_id FROM studio_invites WHERE code = ?").get(code)?.studio_id as string | undefined : undefined;
  if (!id || !registered(id)) { if (misses.size > 5000) misses.clear(); record.count++; misses.set(person.sub, record); throw new RequestError("邀请码不对，或已经失效", 404); }
  misses.delete(person.sub);
  within(id, () => {
    if (memberForGoogle(person.sub)) return;
    const plan = currentPlan();
    if (plan && people() >= plan.people) throw new RequestError("这个工作室的人数已满", 409);
    admit({ ...person, name: person.email.split("@")[0].slice(0, 40) }, "member");
  });
  await enter(request, id, person);
}
// 已有密码账户的人：先登录，再把刚验证过的 Google 账号绑上
export async function linkGuest() {
  const person = await cookieGuest();
  if (!person) throw new RequestError("请重新用 Google 登录", 401);
  await linkGoogle({ sub: person.sub, email: person.email }); rememberPlace(person.sub); await forgetGuest(person.sub);
}

export function requireProjectRoom() {
  const plan = currentPlan();
  if (plan && Number(db().prepare("SELECT COUNT(*) AS n FROM projects").get()!.n) >= plan.projects) throw new RequestError(plan.name + "方案最多 " + plan.projects + " 个项目", 403);
}
export async function folderSize(path: string): Promise<number> {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  const sizes = await Promise.all(entries.map((entry) => entry.isDirectory() ? folderSize(join(path, entry.name)) : stat(join(path, entry.name)).then((file) => file.size, () => 0)));
  return sizes.reduce((sum, size) => sum + size, 0);
}
export async function requireSpace(incoming = 0) {
  const plan = currentPlan(); if (!plan) return;
  if (await folderSize(dataDir()) + (Number.isFinite(incoming) ? incoming : 0) > plan.gigabytes * 1024 ** 3) throw new RequestError(plan.name + "方案的 " + plan.gigabytes + " GB 存储已用完，请先清理素材", 413);
}
