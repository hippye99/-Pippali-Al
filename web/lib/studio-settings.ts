import { createHash } from "node:crypto";
import { currentPlan, folderSize } from "./studios";
import { includedId } from "./connection-types";
import { isHosted, mainStudio } from "./studio-scope";
import { mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir, db, RequestError } from "./runs";
import { defaultStudioName, type BrandSlot, type StudioProfile, type SystemInfo } from "./account-types";
import { initialDefaults, ratios, resolutions, type StudioDefaults } from "./studio-defaults";

type BrandFile = { file: string; mime: string };
export const brandLimit = 2 * 1024 * 1024;
const slots: BrandSlot[] = ["logo", "logo_dark", "mark"];
const directory = () => join(dataDir(), "brand");

function read(key: string) { return db().prepare("SELECT value FROM studio_settings WHERE key = ?").get(key)?.value as string | undefined; }
function write(key: string, value: string | null) {
  if (value === null) db().prepare("DELETE FROM studio_settings WHERE key = ?").run(key);
  else db().prepare("INSERT INTO studio_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(key, value, Date.now());
}
export function readSlot(value: string): BrandSlot {
  if (!slots.includes(value as BrandSlot)) throw new RequestError("图片位置无效", 404);
  return value as BrandSlot;
}
export function brandFile(slot: BrandSlot) {
  const value = read("brand." + slot);
  if (!value) return null;
  const item = JSON.parse(value) as BrandFile;
  return { ...item, path: join(directory(), item.file) };
}

// 没改名也没换图时用 Pippali 的图；改了名但没传图，就用名字代替，不再露出 Pippali 的标志
export function studioProfile(): StudioProfile {
  const name = read("name") || defaultStudioName, plan = currentPlan(), original = name === defaultStudioName || plan?.brand === false;
  const files = Object.fromEntries(slots.map((slot) => [slot, brandFile(slot)])) as Record<BrandSlot, BrandFile | null>;
  const url = (slot: BrandSlot) => files[slot] ? "/api/brand/" + slot + "?v=" + files[slot]!.file.split(".")[0].split("-")[1] : null;
  const logo = url("logo") || (original ? "/brand/logo-full.png" : null);
  return { name, logo, logoDark: url("logo_dark") || logo, mark: url("mark") || (original ? "/brand/logo-mark.png" : "/api/brand/mark?name=" + encodeURIComponent(name)), googleClientId: googleClientId(), hosted: isHosted(), canBrand: plan?.brand !== false, plan: plan && { id: plan.id, name: plan.name },
    custom: { logo: !!files.logo, logo_dark: !!files.logo_dark, mark: !!files.mark } };
}
// 客户端 ID 是公开信息，会出现在 Google 的登录网址里
export const googleClientId = () => db(mainStudio).prepare("SELECT value FROM studio_settings WHERE key = 'google_client_id'").get()?.value as string | undefined || "";
export function saveGoogleClient(value: unknown) {
  if (isHosted()) throw new RequestError("这里不能修改 Google 登录", 403);
  const id = typeof value === "string" ? value.trim() : null;
  if (id === null || id && !/^\d{4,20}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/.test(id)) throw new RequestError("客户端 ID 格式不对，应该以 .apps.googleusercontent.com 结尾");
  if (!id && !db().prepare("SELECT 1 FROM members WHERE role = 'owner' AND password_hash IS NOT NULL").get() && db().prepare("SELECT 1 FROM members").get()) throw new RequestError("负责人都只用 Google 登录，关掉后没人能进来。请先给负责人设置密码");
  write("google_client_id", id || null);
}
export function letterMark() {
  const letter = [...studioProfile().name][0].toUpperCase().replace(/[&<>"']/g, (char) => "&#" + char.charCodeAt(0) + ";");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#3e62d0"/><text x="32" y="33" fill="#fff" font-family="Manrope,PingFang SC,Noto Sans CJK SC,sans-serif" font-size="34" font-weight="650" text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`;
}
export function renameStudio(value: unknown) {
  if (typeof value !== "string" || !value.trim() || [...value.trim()].length > 30 || /[\x00-\x1f]/.test(value)) throw new RequestError("请填写工作室名称，最多 30 字");
  write("name", value.trim() === defaultStudioName ? null : value.trim());
}

function imageType(buffer: Buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ["png", "image/png"];
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ["jpg", "image/jpeg"];
  if (buffer.subarray(0, 4).toString("latin1") === "RIFF" && buffer.subarray(8, 12).toString("latin1") === "WEBP") return ["webp", "image/webp"];
  if (/^﻿?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i.test(buffer.toString("utf8"))) return ["svg", "image/svg+xml"];
  throw new RequestError("请选择 PNG、SVG、WebP 或 JPG 图片");
}
export async function saveBrand(slot: BrandSlot, file: unknown) {
  if (currentPlan()?.brand === false) throw new RequestError("当前方案不能更换 logo", 403);
  if (!(file instanceof File) || !file.size) throw new RequestError("请选择图片");
  if (file.size > brandLimit) throw new RequestError("图片不能超过 2 MB", 413);
  const buffer = Buffer.from(await file.arrayBuffer()), [extension, mime] = imageType(buffer), old = brandFile(slot);
  const name = slot + "-" + createHash("sha256").update(buffer).digest("hex").slice(0, 16) + "." + extension;
  await mkdir(directory(), { recursive: true });
  await writeFile(join(directory(), name), buffer);
  write("brand." + slot, JSON.stringify({ file: name, mime } satisfies BrandFile));
  if (old && old.file !== name) await unlink(old.path).catch(() => {});
}
export async function clearBrand(slot: BrandSlot) {
  const old = brandFile(slot); write("brand." + slot, null);
  if (old) await unlink(old.path).catch(() => {});
}

export function studioDefaults(): StudioDefaults { return { ...initialDefaults, ...JSON.parse(read("defaults") || "{}") }; }
export function saveDefaults(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RequestError("请求格式无效");
  const next = { ...studioDefaults() } as Record<string, unknown>;
  for (const [key, item] of Object.entries(value)) {
    const text = (limit: number, required: boolean) => typeof item === "string" && item.length <= limit && (!required || !!item.trim());
    const whole = (low: number, high: number) => Number.isInteger(item) && (item as number) >= low && (item as number) <= high;
    const service = (kind: string) => item === "" || typeof item === "string" && !!db().prepare("SELECT 1 FROM connections WHERE id = ? AND kind = ?").get(item, kind);
    const valid = key === "text_connection" ? isHosted() && item === includedId || service("api_key") : key === "voice_connection" ? service("voice") : key === "video_connection" ? service("ark_video")
      : key === "ratio" ? ratios.includes(item as never) : key === "resolution" ? resolutions.includes(item as never)
      : key === "script_seconds" ? whole(5, 60) : key === "board_shots" ? whole(1, 12)
      : key === "script_style" ? text(200, true) : key === "board_style" ? text(500, true) : key === "script_audience" ? text(200, false) : false;
    if (!valid) throw new RequestError("设置内容无效，请检查后重试");
    next[key] = typeof item === "string" ? item.trim() : item;
  }
  write("defaults", JSON.stringify(next));
}

export async function systemInfo(): Promise<SystemInfo> {
  const entries = await readdir(dataDir(), { withFileTypes: true }).catch(() => []), sizes = { database: 0, assets: 0, other: 0 };
  for (const entry of entries) {
    if (entry.name === "studios") continue; // 其他工作室的数据不算在主工作室里
    const path = join(dataDir(), entry.name), size = entry.isDirectory() ? await folderSize(path) : await stat(path).then((file) => file.size, () => 0);
    sizes[entry.name.startsWith("runs.sqlite") ? "database" : entry.name === "assets" ? "assets" : "other"] += size;
  }
  const count = (sql: string) => Number(db().prepare(sql).get()!.n), last = db().prepare("SELECT MAX(created_at) AS at FROM external_imports").get()!.at as number | null;
  return { limit: currentPlan()?.gigabytes ?? null, directory: isHosted() ? "" : dataDir(), sizes, assets: count("SELECT COUNT(*) AS n FROM media_assets WHERE deleted_at IS NULL"), trash: count("SELECT COUNT(*) AS n FROM media_assets WHERE deleted_at IS NOT NULL"),
    mcp: { ready: !isHosted() && (process.env.PIPPALI_MCP_TOKEN || "").length >= 32, imports: count("SELECT COUNT(*) AS n FROM external_imports"), last_import_at: last } };
}
