import { readBody } from "../../../lib/accounts";
import { checkOrigin, handle } from "../../../lib/runs";
import { renameStudio, saveDefaults, saveGoogleClient, studioDefaults, studioProfile } from "../../../lib/studio-settings";

export function GET() {
  return handle(async () => Response.json({ ...studioProfile(), defaults: studioDefaults() }, { headers: { "Cache-Control": "no-store" } }));
}
export function PATCH(request: Request) {
  return handle(async () => { checkOrigin(request); const body = await readBody(request);
    if (body.defaults !== undefined) saveDefaults(body.defaults); else if (body.google_client_id !== undefined) saveGoogleClient(body.google_client_id); else renameStudio(body.name);
    return Response.json({ ...studioProfile(), defaults: studioDefaults() }); }, "owner");
}
