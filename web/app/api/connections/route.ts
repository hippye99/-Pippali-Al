import { checkOrigin, db, handle, RequestError } from "../../../lib/runs";
import { isModelKind } from "../../../lib/connection-types";
import { includedModel } from "../../../lib/included-model";
import { createConnection, publicColumns, requirePublicAddress } from "../../../lib/connections";

export function GET(request: Request) {
  return handle(async () => {
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind && kind !== "comfyui" && !isModelKind(kind)) throw new RequestError("连接类型无效");
    const included = new URL(request.url).searchParams.get("use") === "text" ? includedModel() : undefined;
    const own = db().prepare("SELECT " + publicColumns + " FROM connections" +
      (kind ? " WHERE kind = ?" : "") + " ORDER BY created_at DESC, id DESC").all(...(kind ? [kind] : []));
    // 还有次数时排第一，用完后排到自己的模型后面
    return Response.json({ connections: !included ? own : included.uses!.left ? [included, ...own] : [...own, included] },
    { headers: { "Cache-Control": "no-store" } });
  });
}

export function POST(request: Request) {
  return handle(async () => {
    checkOrigin(request);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > 2200000) throw new RequestError("连接配置不能超过 2 MB", 413);
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("配置格式无效");
    await requirePublicAddress(body.base_url);
    return Response.json(createConnection(body), { status: 201 });
  }, "owner");
}
