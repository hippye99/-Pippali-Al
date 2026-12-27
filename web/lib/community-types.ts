// 粉丝共创页（/games）：凭邀请码进入，进来的人都能看进度、看所有投稿、投想法，管理员维护
export const stages = [
  { id: "plan", name: "定方案", hint: "把想法整理成玩法" },
  { id: "rough", name: "粗糙版", hint: "用方块和文字先验证好不好玩" },
  { id: "making", name: "制作中", hint: "补画面、声音和内容" },
  { id: "testing", name: "测试中", hint: "请人试玩，改问题" },
  { id: "released", name: "已上线", hint: "可以玩到了" },
] as const;
export type StageId = (typeof stages)[number]["id"];
export const stageName = (id: string) => stages.find((item) => item.id === id)?.name || "";

export const ideaStatuses = { new: "已收到", reading: "在看", taken: "已采用", passed: "暂时不做" } as const;
export type IdeaStatus = keyof typeof ideaStatuses;
export const parts = { idea: "只出想法", together: "想一起做" } as const;
export type Part = keyof typeof parts;

export type GameUpdate = { id: string; body: string; stage: StageId; created_at: number };
export type Game = { id: string; title: string; summary: string; body: string; credit: string; link: string; stage: StageId; visible: boolean; created_at: number; updated_at: number; latest: GameUpdate | null };
export type GameDetail = Game & { updates: GameUpdate[] };
export type Idea = {
  id: string; code: string; name: string; title: string; body: string; reference: string; part: Part; contact: string;
  status: IdeaStatus; reply: string; replied_at: number | null; project_id: string | null; created_at: number;
};
/** 进来的人都能看到的内容，不含联系方式和邀请码 */
export type PublicIdea = Omit<Idea, "code" | "contact" | "project_id"> & { project: { id: string; title: string } | null };
export type Code = { code: string; note: string; uses: number; used: number; closed: boolean; created_at: number };
export type Notice = { id: string; title: string; body: string; pinned: boolean; created_at: number };
export type ManageData = { notices: Notice[]; games: GameDetail[]; ideas: Idea[]; codes: Code[] };
