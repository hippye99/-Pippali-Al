import { readBody } from "../../../../lib/accounts";
import { enterCommunity } from "../../../../lib/community";
import { checkOrigin, handle } from "../../../../lib/runs";

export function POST(request: Request) { return handle(async () => { checkOrigin(request); await enterCommunity(request, (await readBody(request)).code); return Response.json({ ok: true }); }, "public"); }
