import { randomInt, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { accountsEnabled, currentViewer, digest, isSecure, memberForGoogle, newToken, resolveStudio } from "./accounts";
import { db, idPattern, RequestError } from "./runs";
import { isHosted, mainStudio, within } from "./studio-scope";
import { ideaStatuses, parts, stages, type Code, type Game, type GameDetail, type GameUpdate, type Idea, type IdeaStatus, type ManageData, type Notice, type Part, type PublicIdea, type StageId } from "./community-types";

// 共创数据只有一份，都在主工作室的数据库里，和访客当前在哪个工作室无关
const main = () => db(mainStudio);
const newId = () => randomUUID().replaceAll("-", "");
// 去掉容易看错的 0 O 1 I L；8 位有八千多亿种，猜不出来
const letters = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () => Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
const plain = (value: unknown) => typeof value === "string" ? value.slice(0, 60).toUpperCase().replace(/[^0-9A-Z]/g, "") : "";

function text(value: unknown, label: string, limit: number, required = false) {
  const result = typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
  if (required && !result) throw new RequestError("请填写" + label);
  if ([...result].length > limit) throw new RequestError(label + "最多 " + limit + " 字");
  if (/[\x00-\x08\x0b-\x1f]/.test(result)) throw new RequestError(label + "里有不支持的字符");
  return result;
}
function choice<T extends string>(value: unknown, options: readonly T[], label: string): T {
  if (!options.includes(value as T)) throw new RequestError(label + "无效");
  return value as T;
}
const stageIds = stages.map((item) => item.id);

// 超级权限：名单里的成员才能改；名单是空的时候，由主工作室的负责人管理
export async function isCommunityAdmin() {
  return within(await resolveStudio(), async () => {
    if (!within(mainStudio, accountsEnabled)) return true;
    const viewer = await currentViewer(); if (!viewer) return false;
    let id: string | undefined = viewer.id;
    if (isHosted()) {
      const sub = db().prepare("SELECT sub FROM member_google WHERE member_id = ?").get(viewer.id)?.sub as string | undefined;
      id = sub && within(mainStudio, () => memberForGoogle(sub));
    }
    if (!id) return false;
    const admins = main().prepare("SELECT member_id FROM community_admins").all();
    return admins.length ? admins.some((row) => row.member_id === id) : !!main().prepare("SELECT 1 FROM members WHERE id = ? AND role = 'owner'").get(id);
  });
}
async function requireAdmin() {
  if (await isCommunityAdmin()) return;
  if (!await currentViewer()) throw new RequestError("请先登录", 401);
  throw new RequestError("只有管理员可以修改这里", 403);
}

const updatesOf = (id: string) => main().prepare("SELECT id,body,stage,created_at FROM community_updates WHERE project_id = ? ORDER BY created_at DESC, id").all(id).map((row) => ({ ...row }) as GameUpdate);
function detail(row: Record<string, unknown>): GameDetail {
  const updates = updatesOf(row.id as string);
  return { ...row, visible: !!row.visible, updates, latest: updates[0] || null } as GameDetail;
}
export function listGames(all: boolean): Game[] {
  return main().prepare("SELECT * FROM community_projects " + (all ? "" : "WHERE visible = 1 ") + "ORDER BY updated_at DESC, id").all().map((row) => { const { updates: _, ...game } = detail(row); return game; });
}
export function findGame(id: string, all: boolean) {
  const row = idPattern.test(id) ? main().prepare("SELECT * FROM community_projects WHERE id = ?").get(id) : undefined;
  return row && (all || row.visible) ? detail(row) : null;
}

// 置顶的在前，其余按时间从新到旧
export const listNotices = () => main().prepare("SELECT * FROM community_notices ORDER BY pinned DESC, created_at DESC, id").all().map((row) => ({ ...row, pinned: !!row.pinned }) as Notice);

// 填对邀请码后在这台设备上记一年；邀请码停用后，用它进来的人也看不到了
const passCookie = "pippali_games", passDays = 365;
async function currentPass() {
  const token = (await cookies()).get(passCookie)?.value;
  return token ? main().prepare("SELECT p.code FROM community_passes p JOIN community_codes c ON c.code = p.code WHERE p.token_hash = ? AND c.closed = 0").get(digest(token))?.code as string | undefined : undefined;
}
export async function communityAccess() { const admin = await isCommunityAdmin(); return { admin, allowed: admin || !!await currentPass() }; }
const spaced = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");
export async function enterCommunity(request: Request, value: unknown) {
  const code = plain(value); if (!code) throw new RequestError("请填写邀请码");
  // 已经进来过的设备再填一次，不多扣次数
  if (await currentPass() === code) return;
  if (!main().prepare("UPDATE community_codes SET used = used + 1 WHERE code = ? AND closed = 0 AND used < uses").run(code).changes) throw new RequestError("邀请码不对，或已经用完了", 404);
  const token = newToken(); main().prepare("INSERT INTO community_passes(token_hash,code,created_at) VALUES(?,?,?)").run(digest(token), code, Date.now());
  (await cookies()).set(passCookie, token, { httpOnly: true, sameSite: "lax", secure: isSecure(request), path: "/", maxAge: passDays * 86_400 });
}

const dailyIdeas = 100;
export async function submitIdea(body: Record<string, unknown>) {
  const { admin, allowed } = await communityAccess(); if (!allowed) throw new RequestError("请先填写邀请码", 401);
  const key = body.request_key; if (typeof key !== "string" || !idPattern.test(key)) throw new RequestError("请刷新页面后再提交");
  const code = await currentPass() || "", now = Date.now(), values = [
    text(body.name, "称呼", 40, true), text(body.title, "想法名称", 60, true), text(body.body, "想法", 3000, true), text(body.reference, "参考游戏", 300),
    choice(body.part, Object.keys(parts) as Part[], "参与方式"), text(body.contact, "联系方式", 100),
  ];
  // 每个邀请码一天有上限，防止有人刷屏
  if (!admin && Number(main().prepare("SELECT COUNT(*) AS n FROM community_ideas WHERE code = ? AND created_at > ?").get(code, now - 86_400_000)!.n) >= dailyIdeas) throw new RequestError("今天的投稿太多了，请明天再来", 429);
  // 网络断了重新提交同一份，不会多出一条
  main().prepare("INSERT OR IGNORE INTO community_ideas(id,request_key,code,name,title,body,reference,part,contact,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)").run(newId(), key, code, ...values, now);
}
export function listIdeas(all: boolean): PublicIdea[] {
  return main().prepare("SELECT id,name,title,body,reference,part,status,reply,replied_at,created_at,project_id FROM community_ideas ORDER BY created_at DESC, id").all().map((row) => {
    const { project_id, ...idea } = row, project = project_id ? findGame(project_id as string, all) : null;
    return { ...idea, project: project && { id: project.id, title: project.title } } as PublicIdea;
  });
}

export async function manageData(): Promise<ManageData> {
  await requireAdmin();
  return {
    notices: listNotices(),
    games: main().prepare("SELECT * FROM community_projects ORDER BY updated_at DESC, id").all().map(detail),
    ideas: main().prepare("SELECT id,code,name,title,body,reference,part,contact,status,reply,replied_at,project_id,created_at FROM community_ideas ORDER BY created_at DESC, id").all().map((row) => ({ ...row, code: spaced(row.code as string) }) as Idea),
    codes: main().prepare("SELECT * FROM community_codes ORDER BY created_at DESC, code").all().map((row) => ({ ...row, code: spaced(row.code as string), closed: !!row.closed }) as Code),
  };
}

function known(table: "community_projects" | "community_notices" | "community_updates" | "community_ideas", value: unknown) {
  if (typeof value !== "string" || !idPattern.test(value) || !main().prepare("SELECT 1 FROM " + table + " WHERE id = ?").get(value)) throw new RequestError("这条内容已经不在了，请刷新页面", 404);
  return value;
}
function webLink(value: unknown) {
  const link = text(value, "试玩链接", 500);
  if (link && !(URL.canParse(link) && ["https:", "http:"].includes(new URL(link).protocol))) throw new RequestError("试玩链接要以 https:// 开头");
  return link;
}
const actions: Record<string, (body: Record<string, unknown>) => { id?: string } | void> = {
  save_game(body) {
    const values = [text(body.title, "项目名称", 60, true), text(body.summary, "一句话介绍", 120, true), text(body.body, "详细介绍", 4000), text(body.credit, "想法来自", 60), webLink(body.link), choice<StageId>(body.stage, stageIds, "阶段"), body.visible === true ? 1 : 0], now = Date.now();
    if (body.id) { const id = known("community_projects", body.id); main().prepare("UPDATE community_projects SET title=?,summary=?,body=?,credit=?,link=?,stage=?,visible=?,updated_at=? WHERE id=?").run(...values, now, id); return { id }; }
    const idea = body.idea_id ? known("community_ideas", body.idea_id) : null, id = newId(), connection = main();
    connection.exec("BEGIN IMMEDIATE");
    try {
      connection.prepare("INSERT INTO community_projects(title,summary,body,credit,link,stage,visible,created_at,updated_at,id) VALUES(?,?,?,?,?,?,?,?,?,?)").run(...values, now, now, id);
      if (idea) connection.prepare("UPDATE community_ideas SET project_id = ?, status = 'taken' WHERE id = ?").run(id, idea);
      connection.exec("COMMIT");
    } catch (error) { if (connection.isTransaction) connection.exec("ROLLBACK"); throw error; }
    return { id };
  },
  delete_game(body) { main().prepare("DELETE FROM community_projects WHERE id = ?").run(known("community_projects", body.id)); },
  // 改公告不动发布时间
  save_notice(body) {
    const values = [text(body.title, "公告标题", 60, true), text(body.body, "公告内容", 2000), body.pinned === true ? 1 : 0];
    if (body.id) main().prepare("UPDATE community_notices SET title=?,body=?,pinned=? WHERE id=?").run(...values, known("community_notices", body.id));
    else main().prepare("INSERT INTO community_notices(title,body,pinned,created_at,id) VALUES(?,?,?,?,?)").run(...values, Date.now(), newId());
  },
  delete_notice(body) { main().prepare("DELETE FROM community_notices WHERE id = ?").run(known("community_notices", body.id)); },
  // 发一条进展，同时把项目推到选中的阶段
  add_update(body) {
    const project = known("community_projects", body.id), words = text(body.body, "进展", 2000, true), stage = choice<StageId>(body.stage, stageIds, "阶段"), now = Date.now(), connection = main();
    connection.exec("BEGIN IMMEDIATE");
    try {
      connection.prepare("INSERT INTO community_updates(id,project_id,body,stage,created_at) VALUES(?,?,?,?,?)").run(newId(), project, words, stage, now);
      connection.prepare("UPDATE community_projects SET stage = ?, updated_at = ? WHERE id = ?").run(stage, now, project);
      connection.exec("COMMIT");
    } catch (error) { if (connection.isTransaction) connection.exec("ROLLBACK"); throw error; }
  },
  delete_update(body) { main().prepare("DELETE FROM community_updates WHERE id = ?").run(known("community_updates", body.id)); },
  answer_idea(body) {
    const id = known("community_ideas", body.id), reply = text(body.reply, "回复", 2000), status = choice(body.status, Object.keys(ideaStatuses) as IdeaStatus[], "状态"), project = body.project_id ? known("community_projects", body.project_id) : null;
    const before = main().prepare("SELECT reply,replied_at FROM community_ideas WHERE id = ?").get(id)!;
    main().prepare("UPDATE community_ideas SET reply = ?, replied_at = ?, status = ?, project_id = ? WHERE id = ?").run(reply, !reply ? null : reply === before.reply ? before.replied_at : Date.now(), status, project, id);
  },
  delete_idea(body) { main().prepare("DELETE FROM community_ideas WHERE id = ?").run(known("community_ideas", body.id)); },
  add_code(body) {
    const uses = Number(body.uses); if (!Number.isSafeInteger(uses) || uses < 1 || uses > 500) throw new RequestError("能进的次数填 1–500");
    main().prepare("INSERT INTO community_codes(code,note,uses,created_at) VALUES(?,?,?,?)").run(newCode(), text(body.note, "备注", 60), uses, Date.now());
  },
  toggle_code(body) { main().prepare("UPDATE community_codes SET closed = ? WHERE code = ?").run(body.closed === true ? 1 : 0, plain(body.code)); },
};
export async function manage(body: Record<string, unknown>) {
  await requireAdmin();
  if (typeof body.action !== "string" || !Object.hasOwn(actions, body.action)) throw new RequestError("操作无效");
  return { ...actions[body.action](body), data: await manageData() };
}
