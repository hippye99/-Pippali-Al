import { changeRole, readBody, removeMember } from "../../../../lib/accounts";
import { checkOrigin, handle } from "../../../../lib/runs";

type Context = { params: Promise<{ id: string }> };
export function PATCH(request: Request, context: Context) {
  return handle(async () => { checkOrigin(request); changeRole((await context.params).id, (await readBody(request)).role); return Response.json({ ok: true }); }, "owner");
}
export function DELETE(request: Request, context: Context) {
  return handle(async () => { checkOrigin(request); removeMember((await context.params).id); return Response.json({ ok: true }); }, "owner");
}
