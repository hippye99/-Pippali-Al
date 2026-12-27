import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./workbench.css";
import { accountsEnabled, currentViewer, resolveStudio } from "../lib/accounts";
import { isCommunityAdmin } from "../lib/community";
import { listPlaces } from "../lib/studios";
import { within } from "../lib/studio-scope";
import { db } from "../lib/runs";
import { studioDefaults, studioProfile } from "../lib/studio-settings";
import { themeScript } from "../lib/theme";
import { SignInGate } from "./components/sign-in";
import { StudioProvider } from "./components/studio-context";
import { StudioShell } from "./components/studio-shell";

export async function generateMetadata(): Promise<Metadata> {
  // 名称和图标随设置变化，不能在构建时定死
  const { name, mark } = within(await resolveStudio(), studioProfile);
  return { title: { default: "工作台 · " + name, template: "%s · " + name }, description: name + "：项目、素材、制作与交付", icons: { icon: mark } };
}

async function readStudio() {
  const viewer = await currentViewer(), sub = viewer && db().prepare("SELECT sub FROM member_google WHERE member_id = ?").get(viewer.id)?.sub as string | undefined;
  return { profile: studioProfile(), defaults: studioDefaults(), viewer, places: sub ? listPlaces(sub) : [], locked: !viewer && accountsEnabled() };
}
export default async function Layout({ children }: { children: ReactNode }) {
  const { locked, ...studio } = await within(await resolveStudio(), readStudio);
  return <html lang="zh-CN" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body><StudioProvider {...studio} community={await isCommunityAdmin()}>
    {locked ? <SignInGate>{children}</SignInGate> : <StudioShell>{children}</StudioShell>}
  </StudioProvider></body></html>;
}
