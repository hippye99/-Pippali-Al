import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountPanel, AppearancePanel, MembersPanel } from "../../components/settings";
import { DefaultsPanel, McpPanel, StoragePanel } from "../../components/settings-studio";
import { ComfyPanel, ModelServices } from "../../components/connection-manager";

const sections: Record<string, { title: string; panel: () => React.ReactNode }> = {
  members: { title: "成员与登录", panel: MembersPanel }, defaults: { title: "制作默认值", panel: DefaultsPanel },
  models: { title: "模型服务", panel: ModelServices }, comfyui: { title: "ComfyUI", panel: ComfyPanel }, mcp: { title: "MCP 接入", panel: McpPanel },
  account: { title: "我的账户", panel: AccountPanel }, appearance: { title: "外观", panel: AppearancePanel }, storage: { title: "存储与备份", panel: StoragePanel },
};
type Props = { params: Promise<{ section: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: sections[(await params).section]?.title }; }
export default async function Page({ params }: Props) {
  const section = Object.hasOwn(sections, (await params).section) ? sections[(await params).section] : notFound(), Panel = section.panel;
  return <Panel />;
}
