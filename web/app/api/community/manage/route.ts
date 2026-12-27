import { readBody } from "../../../../lib/accounts";
import { manage, manageData } from "../../../../lib/community";
import { checkOrigin, handle } from "../../../../lib/runs";

// 权限在 manage / manageData 里按管理员名单检查，不看当前工作室的角色
export function GET() { return handle(async () => Response.json(await manageData(), { headers: { "Cache-Control": "no-store" } }), "public"); }
export function POST(request: Request) { return handle(async () => { checkOrigin(request); return Response.json(await manage(await readBody(request))); }, "public"); }
