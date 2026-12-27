import { readFile } from "node:fs/promises";
import { handle, RequestError } from "../../../../lib/runs";
import { brandFile, letterMark, readSlot } from "../../../../lib/studio-settings";

// 登录页也要显示 logo，所以这里不检查登录。SVG 可能带脚本，用 CSP 沙箱禁止执行
const safe = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" };
export function GET(request: Request, context: { params: Promise<{ slot: string }> }) {
  return handle(async () => {
    const slot = readSlot((await context.params).slot), item = brandFile(slot);
    if (!item && slot === "mark") return new Response(letterMark(), { headers: { ...safe, "Content-Type": "image/svg+xml", "Cache-Control": "no-cache" } });
    const buffer = item && await readFile(item.path).catch(() => null);
    if (!item || !buffer) throw new RequestError("图片不存在", 404);
    return new Response(new Uint8Array(buffer), { headers: { ...safe, "Content-Type": item.mime, "Cache-Control": new URL(request.url).searchParams.has("v") ? "public, max-age=31536000, immutable" : "no-cache" } });
  }, "public");
}
