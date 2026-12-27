// 新建内容时预先填好的值。都能在各自页面里临时改，不影响已有内容
export const ratios = ["16:9", "9:16", "1:1"] as const, resolutions = ["480p", "720p"] as const;
export type StudioDefaults = {
  text_connection: string; voice_connection: string; video_connection: string;
  ratio: (typeof ratios)[number]; resolution: (typeof resolutions)[number];
  script_seconds: number; script_style: string; script_audience: string; board_shots: number; board_style: string;
};
export const initialDefaults: StudioDefaults = {
  text_connection: "", voice_connection: "", video_connection: "", ratio: "16:9", resolution: "720p",
  script_seconds: 30, script_style: "自然、清晰，有完整的开场和结尾", script_audience: "", board_shots: 6, board_style: "统一角色外观，自然光线，清晰构图，镜头衔接连贯",
};
// 默认服务被停用或测试失败时，退回到第一个能用的
export function pickService(services: { id: string; enabled: number; check_status: string; uses?: { left: number } }[], preferred: string) {
  const usable = services.filter((item) => item.enabled && item.check_status === "ok" && item.uses?.left !== 0);
  return (usable.find((item) => item.id === preferred) || usable[0])?.id || "";
}
