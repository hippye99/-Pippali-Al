import { readBody, signIn, signOut } from "../../../lib/accounts";
import { checkOrigin, handle } from "../../../lib/runs";

export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); await signIn(request, await readBody(request)); return Response.json({ ok: true }); }, "public");
}
export function DELETE(request: Request) {
  return handle(async () => { checkOrigin(request); await signOut(); return Response.json({ ok: true }); }, "public");
}
