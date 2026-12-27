export type ConnectionKind = "comfyui" | "api_key" | "ark_video" | "voice";

// 模型按生成什么来分，接口是哪家的格式另外说明。api_key 是语言模型，名字沿用早期数据
export type ModelKind = Exclude<ConnectionKind, "comfyui">;
export const modelKinds: { id: ModelKind; name: string; use: string; api: string; address: string; hint: string; example: string }[] = [
  { id: "api_key", name: "语言模型（LLM）", use: "写剧本、拆分镜，以及画板卡片和 Agent", api: "OpenAI 兼容", address: "https://your-service.com/v1", hint: "填写供应商提供的基础地址，通常以 /v1 结尾。", example: "例如，MiniMax 语言模型" },
  { id: "ark_video", name: "视频生成模型", use: "AI 镜头和整组镜头", api: "火山方舟", address: "https://ark.cn-beijing.volces.com/api/v3", hint: "填写以 /api/v3 结尾的基础地址。模型 ID 或推理接入点 ID 须已开通视频能力。", example: "例如，方舟视频模型" },
  { id: "voice", name: "语音合成模型", use: "AI 配音", api: "OpenAI 兼容的语音接口", address: "https://your-service.com/v1", hint: "填写供应商提供的基础地址，通常以 /v1 结尾。服务要能输出 WAV。", example: "例如，配音模型" },
];
export const isModelKind = (value: unknown): value is ModelKind => modelKinds.some((item) => item.id === value);

/** 套餐自带的文本模型在界面和接口里用这个编号 */
export const includedId = "included";
export type IncludedUses = { total: number; left: number; once: boolean };

export type ServiceConnection = {
  id: string;
  kind: ConnectionKind;
  name: string;
  base_url: string;
  model: string;
  key_suffix: string;
  image_node: string;
  output_node: string;
  price_per_hour_cents: number;
  expected_seconds: number;
  enabled: number;
  created_at: number;
  updated_at: number;
  checked_at: number | null;
  check_status: "" | "ok" | "error";
  /** Text models: price per million tokens, in cents. 0 = not set. */
  input_price_cents: number;
  output_price_cents: number;
  /** 只有套餐自带的模型才有：一共几次、还剩几次、是否只给一次 */
  uses?: IncludedUses;
};
