import { createLink } from "../../../../../lib/accounts";
import { checkOrigin, handle } from "../../../../../lib/runs";

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => { checkOrigin(request); return Response.json(createLink((await context.params).id), { headers: { "Cache-Control": "no-store" } }); }, "owner");
}
