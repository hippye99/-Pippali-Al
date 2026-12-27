import { readBody } from "../../../../lib/accounts";
import { submitIdea } from "../../../../lib/community";
import { checkOrigin, handle } from "../../../../lib/runs";

// 投稿的人不用登录，submitIdea 里检查有没有凭邀请码进来
export function POST(request: Request) { return handle(async () => { checkOrigin(request); await submitIdea(await readBody(request)); return Response.json({ ok: true }, { status: 201 }); }, "public"); }
