import { randomUUID } from "node:crypto";
import { includedId, type IncludedUses, type ServiceConnection } from "./connection-types";
import { connectionToken, getConnection } from "./connections";
import { db, RequestError } from "./runs";
import { currentStudio, isHosted, mainStudio, within } from "./studio-scope";
import { currentPlan } from "./studios";

// 套餐自带的文本模型：主工作室负责人从自己的模型服务里选一个，其他工作室按次数使用。
// 密钥和服务地址始终留在主工作室，用的人只看得到模型名。次数和用量记在主工作室的数据库里
const registry = () => db(mainStudio);
const callsPerUse = 12, useMinutes = 30, sizeLimit = 80_000;

const readChoice = () => registry().prepare("SELECT value FROM studio_settings WHERE key = 'included_connection'").get()?.value as string | undefined;
function chosen() {
  const id = readChoice(), service = id ? within(mainStudio, () => getConnection(id)) : undefined;
  return service?.kind === "api_key" && service.enabled && service.check_status === "ok" ? service : undefined;
}
export const includedReady = () => !!chosen();

// 按北京时间的自然月重置；免费方案的次数只给一次
const period = (once: boolean) => once ? "once" : new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 7);
const usedIn = (name: string) => Number(registry().prepare("SELECT COUNT(*) AS n FROM studio_uses WHERE studio_id = ? AND period = ?").get(currentStudio(), name)!.n);
function uses(): IncludedUses {
  const { uses: total, once } = currentPlan()!;
  return { total, left: Math.max(0, total - usedIn(period(once))), once };
}
const usedUp = ({ total, once }: IncludedUses) => new RequestError((once ? "套餐送的 " : "本月的 ") + total + " 次已经用完。可以在「设置 → 模型服务」接入自己的模型继续用", 403);

export function includedModel(): ServiceConnection | undefined {
  const service = isHosted() ? chosen() : undefined;
  return service && { ...service, id: includedId, name: "套餐自带", base_url: "", key_suffix: "", input_price_cents: 0, output_price_cents: 0, uses: uses() };
}
// 剧本、分镜、画板和 Agent 用这个取模型；配音和视频不能用套餐自带的
export const textModel = (id: unknown) => id === includedId ? includedModel() : getConnection(id);
export function modelAccess(service: ServiceConnection) {
  if (service.id !== includedId) return { address: service.base_url, token: connectionToken(service.id) };
  const source = chosen(); if (!source) throw new RequestError("套餐自带的模型暂时不可用，请稍后再试", 503);
  return { address: source.base_url, token: within(mainStudio, () => connectionToken(source.id)) };
}

// 先占一次再调用模型，同时发出的请求也不会超额
export function startUse(kind: "agent" | "script" | "storyboard") {
  const id = randomUUID().replaceAll("-", ""), { uses: total, once } = currentPlan()!, name = period(once);
  const added = registry().prepare("INSERT INTO studio_uses(id,studio_id,period,kind,calls,created_at) SELECT ?,?,?,?,1,? WHERE (SELECT COUNT(*) FROM studio_uses WHERE studio_id = ? AND period = ?) < ?").run(id, currentStudio(), name, kind, Date.now(), currentStudio(), name, total);
  if (!added.changes) throw usedUp(uses());
  return id;
}
// 一次 Agent 请求会连续调用几次模型，只算一次；次数和时间有上限，不能拿一次请求无限用
export function agentUse(body: { messages: { role: string }[] }, run: unknown) {
  if (JSON.stringify(body).length > sizeLimit) throw new RequestError("这次对话太长了，请开始新对话", 413);
  if (body.messages.at(-1)!.role === "user") return startUse("agent");
  const going = typeof run === "string" && registry().prepare("UPDATE studio_uses SET calls = calls + 1 WHERE id = ? AND studio_id = ? AND kind = 'agent' AND calls < ? AND created_at > ?").run(run, currentStudio(), callsPerUse, Date.now() - useMinutes * 60_000).changes;
  if (!going) throw new RequestError("这次请求已经结束，请重新发一条消息", 409);
  return run as string;
}
export function recordUse(id: string, input: number | null, output: number | null) {
  const price = chosen(), cents = price ? ((input || 0) * price.input_price_cents + (output || 0) * price.output_price_cents) / 1_000_000 : 0;
  registry().prepare("UPDATE studio_uses SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, cents = cents + ? WHERE id = ? AND studio_id = ?").run(input || 0, output || 0, cents, id, currentStudio());
}
// 模型一次都没成功返回，就把次数还回去
export function refundUse(id: string) { return !!registry().prepare("DELETE FROM studio_uses WHERE id = ? AND studio_id = ? AND calls = 1 AND input_tokens = 0 AND output_tokens = 0").run(id, currentStudio()).changes; }

export function includedOverview() {
  const month = registry().prepare("SELECT COUNT(*) AS uses,COUNT(DISTINCT studio_id) AS studios,COALESCE(SUM(input_tokens),0) AS input,COALESCE(SUM(output_tokens),0) AS output,COALESCE(SUM(cents),0) AS cents FROM studio_uses WHERE created_at >= ?").get(Date.parse(period(false) + "-01T00:00:00+08:00"))!;
  const choice = readChoice() || "", source = choice ? within(mainStudio, () => getConnection(choice)) : undefined;
  return { connection_id: source ? choice : "", ready: includedReady(), priced: !!source && (source.input_price_cents > 0 || source.output_price_cents > 0), month: { uses: Number(month.uses), studios: Number(month.studios), input: Number(month.input), output: Number(month.output), cents: Number(month.cents) } };
}
export function chooseIncluded(value: unknown) {
  if (typeof value !== "string") throw new RequestError("请求格式无效");
  if (!value) { registry().prepare("DELETE FROM studio_settings WHERE key = 'included_connection'").run(); return; }
  const service = getConnection(value);
  if (service?.kind !== "api_key" || !service.enabled || service.check_status !== "ok") throw new RequestError("请选择已启用、测试通过的文本模型");
  registry().prepare("INSERT INTO studio_settings(key,value,updated_at) VALUES('included_connection',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(value, Date.now());
}
