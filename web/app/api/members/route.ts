import { addMember, listMembers, readBody } from "../../../lib/accounts";
import { checkOrigin, handle } from "../../../lib/runs";

export function GET() {
  return handle(async () => Response.json({ members: listMembers() }, { headers: { "Cache-Control": "no-store" } }));
}
export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); return Response.json(addMember(await readBody(request)), { status: 201, headers: { "Cache-Control": "no-store" } }); }, "owner");
}
