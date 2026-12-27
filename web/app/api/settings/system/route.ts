import { handle } from "../../../../lib/runs";
import { systemInfo } from "../../../../lib/studio-settings";

export function GET() {
  return handle(async () => Response.json(await systemInfo(), { headers: { "Cache-Control": "no-store" } }), "owner");
}
