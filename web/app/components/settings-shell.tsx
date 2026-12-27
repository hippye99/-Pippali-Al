"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { StudioMark, useStudio } from "./studio-context";
import { Button } from "./ui/button";

type Item = { href: string; label: string; owner?: boolean; local?: boolean; signedIn?: boolean };
const groups: { title: string; items: Item[] }[] = [
  { title: "工作室", items: [{ href: "/settings", label: "工作室信息" }, { href: "/settings/members", label: "成员与登录" }, { href: "/settings/defaults", label: "制作默认值" }] },
  { title: "连接", items: [{ href: "/settings/models", label: "模型服务" }, { href: "/settings/comfyui", label: "ComfyUI" }, { href: "/settings/mcp", label: "MCP 接入", owner: true, local: true }] },
  { title: "个人", items: [{ href: "/settings/account", label: "我的账户", signedIn: true }, { href: "/settings/appearance", label: "外观" }] },
  { title: "数据", items: [{ href: "/settings/storage", label: "存储与备份", owner: true }] },
];
export function SettingsShell({ children }: { children: ReactNode }) {
  const path = usePathname(), { profile, viewer, canManage } = useStudio(), nav = useRef<HTMLElement>(null);
  // 手机上目录是一行横滑的标签，切换后把当前项滚进视野
  useEffect(() => { const item = nav.current?.querySelector<HTMLElement>("[aria-current=page]"); if (item && nav.current) nav.current.scrollLeft = item.offsetLeft - 20; }, [path]);
  return <div className="settings-frame"><a className="skip-navigation" href="#settings-content">跳到主要内容</a>
    <aside className="settings-side"><a className="settings-back" href="/"><ArrowLeft aria-hidden="true" />返回工作台</a>
      <div className="settings-studio"><StudioMark /><strong>{profile.name}</strong></div>
      <nav ref={nav} aria-label="设置">{groups.map((group) => ({ ...group, items: group.items.filter((item) => (!item.owner || canManage) && (!item.local || !profile.hosted) && (!item.signedIn || viewer)) })).filter((group) => group.items.length).map((group) => <section key={group.title}><h2>{group.title}</h2>
        {group.items.map((item) => <Link key={item.href} href={item.href} aria-current={path === item.href ? "page" : undefined}>{item.label}</Link>)}</section>)}</nav>
    </aside>
    <main className="settings-main" id="settings-content" tabIndex={-1}>{children}</main></div>;
}

export function SettingsPage({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <div className="settings-page"><header><div><h1>{title}</h1>{note && <p>{note}</p>}</div>{action}</header>{children}</div>;
}
export function SettingsGroup({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return <section className="settings-group">{title && <h2>{title}</h2>}{note && <p>{note}</p>}<div className="settings-box">{children}</div></section>;
}
export function SettingsRow({ title, note, children, wide }: { title: string; note?: ReactNode; children?: ReactNode; wide?: boolean }) {
  return <div className="settings-line" data-wide={wide || undefined}><div><h3>{title}</h3>{note && <p>{note}</p>}</div>{children && <div className="settings-control">{children}</div>}</div>;
}
export function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return <span className="settings-command"><code>{text}</code><Button type="button" size="icon-sm" variant="ghost" aria-label="复制" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</Button></span>;
}
