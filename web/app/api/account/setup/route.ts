import { createOwner, readBody } from "../../../../lib/accounts";
import { checkOrigin, handle } from "../../../../lib/runs";

export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); await createOwner(request, await readBody(request)); return Response.json({ ok: true }, { status: 201 }); }, "public");
}
