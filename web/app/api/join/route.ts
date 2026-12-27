import { join, readBody } from "../../../lib/accounts";
import { mainStudio, within } from "../../../lib/studio-scope";
import { checkOrigin, handle } from "../../../lib/runs";

export function POST(request: Request) {
  return handle(async () => { checkOrigin(request); const body = await readBody(request); return Response.json(await within(mainStudio, () => join(request, body)), { headers: { "Cache-Control": "no-store" } }); }, "public");
}
