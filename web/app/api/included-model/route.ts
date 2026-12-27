import { readBody } from "../../../lib/accounts";
import { chooseIncluded, includedOverview } from "../../../lib/included-model";
import { checkOrigin, handle, RequestError } from "../../../lib/runs";
import { isHosted } from "../../../lib/studio-scope";

// 只有主工作室的负责人能选套餐自带哪个模型、看总用量
const own = () => { if (isHosted()) throw new RequestError("这里不能修改套餐自带的模型", 403); };
const overview = () => Response.json(includedOverview(), { headers: { "Cache-Control": "no-store" } });
export function GET() { return handle(async () => { own(); return overview(); }, "owner"); }
export function PUT(request: Request) { return handle(async () => { checkOrigin(request); own(); chooseIncluded((await readBody(request)).connection_id); return overview(); }, "owner"); }
