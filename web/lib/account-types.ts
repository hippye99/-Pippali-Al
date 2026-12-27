import type { PlanId } from "./plans";
export type Role = "owner" | "member";
export type Viewer = { id: string; login: string; name: string; role: Role; google_email: string | null };
export type Member = Viewer & { created_at: number; last_login_at: number | null; joined: boolean };
export const roleNames: Record<Role, string> = { owner: "负责人", member: "成员" };

export const defaultStudioName = "Pippali Studio";
export type BrandSlot = "logo" | "logo_dark" | "mark";
export type StudioProfile = { name: string; logo: string | null; logoDark: string | null; mark: string; googleClientId: string; hosted: boolean; canBrand: boolean; plan: { id: PlanId; name: string } | null; custom: Record<BrandSlot, boolean> };
export type SystemInfo = { directory: string; limit: number | null; sizes: { database: number; assets: number; other: number }; assets: number; trash: number; mcp: { ready: boolean; imports: number; last_import_at: number | null } };
export type StudioPlace = { id: string; name: string; current: boolean; /** 方案名；最早的工作室没有方案 */ plan: string | null };
export type GuestStatus = { email: string; signed_in: boolean; free_studio: string | null; text_model: boolean };
export type InviteInfo = { code: string | null; people: number; limit: number | null; plan: string | null };
