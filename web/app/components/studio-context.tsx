"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { StudioPlace, StudioProfile, Viewer } from "../../lib/account-types";
import type { StudioDefaults } from "../../lib/studio-defaults";

// viewer 为 null 表示免登录：还没有人创建账户，谁打开都能用
type Studio = { profile: StudioProfile; defaults: StudioDefaults; viewer: Viewer | null; places: StudioPlace[]; community: boolean };
const StudioContext = createContext<Studio | null>(null);

export function StudioProvider({ children, ...value }: Studio & { children: ReactNode }) { return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>; }
export function useStudio() {
  const value = useContext(StudioContext);
  if (!value) throw new Error("StudioProvider 缺失");
  return { ...value, canManage: !value.viewer || value.viewer.role === "owner" };
}

export function StudioLogo({ className }: { className: string }) {
  const { profile } = useStudio();
  if (!profile.logo) return <span className={className + " studio-logo-text"}>{profile.name}</span>;
  return <>{profile.logoDark !== profile.logo && <img src={profile.logoDark!} alt="" className={className + " logo-for-dark"} />}
    <img src={profile.logo} alt="" className={className + (profile.logoDark !== profile.logo ? " logo-for-light" : "")} /></>;
}

export function StudioMark() { return <img src={useStudio().profile.mark} alt="" />; }

export async function send(path: string, method: string, body?: unknown) {
  const form = body instanceof FormData;
  const response = await fetch(path, { method, ...(body === undefined ? {} : form ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error || "没有完成，请重试");
  return value;
}
