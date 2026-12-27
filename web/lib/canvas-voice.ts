import { db, RequestError } from "./runs";
import { connectionToken, getConnection, requirePublicAddress } from "./connections";
import { bufferedSource, saveSource } from "./assets";
import { linkProjectAssets } from "./projects";
import { resolveCanvasResource } from "./canvases";

// 声音卡一键配音：把文字发给「语音合成模型」，拿回音频存进项目素材，再挂回卡片。
const maxText = 2000, maxAudio = 32 * 1024 * 1024;

// 剧本、便签里常见的 Markdown 记号念出来很怪，先去掉
export function spokenText(value: string) {
  return value.replace(/```[\s\S]*?```/g, "").replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "").replace(/[*_`~]+/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

export async function generateCanvasVoice(canvasId: string, body: Record<string, unknown>) {
  const canvas = db().prepare("SELECT project_id FROM canvases WHERE id=?").get(canvasId);
  if (!canvas) throw new RequestError("画板不存在", 404);
  const service = getConnection(body.connection_id);
  if (!service || service.kind !== "voice" || !service.enabled || service.check_status !== "ok") throw new RequestError("请先选择一个已启用、测试通过的语音合成模型");
  const voice = typeof body.voice === "string" ? body.voice.trim() : "";
  if (!voice || voice.length > 160 || /[\s\x00-\x1f\x7f]/.test(voice)) throw new RequestError("请填写音色 ID（不含空格，最多 160 个字符）");
  const speed = body.speed == null ? 1 : Number(body.speed);
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new RequestError("语速须在 0.25–4 之间");
  if (typeof body.text !== "string") throw new RequestError("没有要念的文字");
  const text = spokenText(body.text);
  if (!text) throw new RequestError("没有要念的文字。在卡片里写上台词，或者把剧本、便签连到声音卡左边");
  if ([...text].length > maxText) throw new RequestError("一次最多念 " + maxText + " 个字，请拆成几张声音卡");
  await requirePublicAddress(service.base_url);
  let response: Response;
  try {
    response = await fetch(service.base_url.replace(/\/+$/, "") + "/audio/speech", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(120_000),
      headers: { Authorization: "Bearer " + connectionToken(service.id), "Content-Type": "application/json" },
      body: JSON.stringify({ model: service.model, input: text, voice, speed, response_format: "wav" }),
    });
  } catch { throw new RequestError("语音服务没有响应，请稍后再试", 502); }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200).replace(/\s+/g, " ");
    throw new RequestError("语音服务返回错误（" + response.status + "）" + (detail ? "：" + detail : ""), 502);
  }
  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length || audio.length > maxAudio) throw new RequestError("语音服务返回的音频为空或超过 32 MB", 502);
  const wav = audio.subarray(0, 4).toString("ascii") === "RIFF", mp3 = audio.subarray(0, 3).toString("ascii") === "ID3" || (audio[0] === 255 && (audio[1] & 224) === 224);
  if (!wav && !mp3) throw new RequestError("语音服务返回的不是 WAV 或 MP3 音频", 502);
  const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().replace(/[\x00-\x1f/\\.]/g, " ").slice(0, 60) : "配音";
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
  const assetId = await saveSource(bufferedSource(label + "_" + stamp + (wav ? ".wav" : ".mp3"), audio), { category: "AI 配音", tags: ["画板"] });
  linkProjectAssets(canvas.project_id as string, [assetId]);
  const reference = { kind: "asset" as const, id: assetId };
  return { reference, resource: resolveCanvasResource(canvas.project_id as string, "audio", reference), characters: [...text].length };
}
