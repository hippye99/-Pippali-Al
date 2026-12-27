import { checkOrigin, handle, RequestError } from "../../../../../lib/runs";
import { generateCanvasVoice } from "../../../../../lib/canvas-voice";

export const maxDuration = 150;

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    checkOrigin(request);
    const length = Number(request.headers.get("content-length"));
    if (!length || length > 20000) throw new RequestError("请求内容过大", 413);
    return Response.json(await generateCanvasVoice((await context.params).id, await request.json()));
  });
}
