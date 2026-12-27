import { readBody, updateAccount } from "../../../lib/accounts";
import { checkOrigin, handle } from "../../../lib/runs";

export function PATCH(request: Request) {
  return handle(async () => { checkOrigin(request); await updateAccount(request, await readBody(request)); return Response.json({ ok: true }); });
}
