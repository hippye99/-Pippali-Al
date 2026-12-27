import { closeInvite, inviteInfo, renewInvite } from "../../../lib/studios";
import { checkOrigin, handle } from "../../../lib/runs";

const info = () => Response.json(inviteInfo(), { headers: { "Cache-Control": "no-store" } });
export function GET() { return handle(async () => info(), "owner"); }
export function POST(request: Request) { return handle(async () => { checkOrigin(request); renewInvite(); return info(); }, "owner"); }
export function DELETE(request: Request) { return handle(async () => { checkOrigin(request); closeInvite(); return info(); }, "owner"); }
