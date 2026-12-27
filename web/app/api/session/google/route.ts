import { readBody } from "../../../../lib/accounts";
import { finishGoogle, startGoogle } from "../../../../lib/google-login";
import { checkOrigin, handle } from "../../../../lib/runs";

const headers = { "Cache-Control": "no-store" };
export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); return Response.json(await startGoogle(request, (await readBody(request)).mode), { headers }); }, "public");
}
export function PUT(request: Request) {
  return handle(async () => { checkOrigin(request); return Response.json(await finishGoogle(request, await readBody(request)), { headers }); }, "public");
}
