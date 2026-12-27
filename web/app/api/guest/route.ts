import { readBody } from "../../../lib/accounts";
import { createStudio, enterStudio, guestStatus, joinByCode, linkGuest } from "../../../lib/studios";
import { checkOrigin, handle, RequestError } from "../../../lib/runs";

// 通过 Google 验证的人：填邀请码加入、创建自己的工作室，或在自己的几个工作室之间切换
export function GET() { return handle(async () => Response.json(await guestStatus(), { headers: { "Cache-Control": "no-store" } }), "public"); }
export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); const body = await readBody(request); await guestStatus(); // 先确认身份，没有的话直接 401
    if (body.action === "join") await joinByCode(request, body.code); else if (body.action === "create") await createStudio(request); else if (body.action === "enter") await enterStudio(request, body.studio); else throw new RequestError("请求格式无效");
    return Response.json({ ok: true }); }, "public");
}
export function PUT(request: Request) { return handle(async () => { checkOrigin(request); await linkGuest(); return Response.json({ ok: true }); }, "public"); }
