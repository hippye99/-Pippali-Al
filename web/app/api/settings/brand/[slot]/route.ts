import { checkOrigin, handle, RequestError } from "../../../../../lib/runs";
import { brandLimit, clearBrand, readSlot, saveBrand, studioProfile } from "../../../../../lib/studio-settings";

type Context = { params: Promise<{ slot: string }> };
export function PUT(request: Request, context: Context) {
  return handle(async () => {
    checkOrigin(request); const slot = readSlot((await context.params).slot);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > brandLimit + 65536) throw new RequestError("图片不能超过 2 MB", 413);
    await saveBrand(slot, (await request.formData()).get("file"));
    return Response.json(studioProfile());
  }, "owner");
}
export function DELETE(request: Request, context: Context) {
  return handle(async () => { checkOrigin(request); await clearBrand(readSlot((await context.params).slot)); return Response.json(studioProfile()); }, "owner");
}
