"use client";
import { UpgradeButton, useUpgrade } from "./upgrade";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { SystemInfo } from "../../lib/account-types";
import type { ServiceConnection } from "../../lib/connection-types";
import { ratios, resolutions, type StudioDefaults } from "../../lib/studio-defaults";
import { AppSelect } from "./form-controls";
import { useTask } from "./settings";
import { Command, SettingsGroup, SettingsPage, SettingsRow } from "./settings-shell";
import { send, useStudio } from "./studio-context";
import { timeAgo } from "./thumbs";
import { Button } from "./ui/button";

export function DefaultsPanel() {
  const { defaults, canManage } = useStudio(), router = useRouter(), task = useTask();
  const [form, setForm] = useState<StudioDefaults>(defaults), [services, setServices] = useState<ServiceConnection[] | null>(null);
  useEffect(() => { void task.run(async () => setServices((await send("/api/connections?use=text", "GET")).connections)); }, []);
  const dirty = JSON.stringify(form) !== JSON.stringify(defaults);
  function change<Key extends keyof StudioDefaults>(key: Key, value: StudioDefaults[Key]) { setForm((old) => ({ ...old, [key]: value })); }
  function submit(event: FormEvent) { event.preventDefault(); void task.run(async () => { await send("/api/settings", "PATCH", { defaults: form }); router.refresh(); return "已保存，下次新建时生效"; }); }
  function service(key: "text_connection" | "voice_connection" | "video_connection", kind: string, title: string, note: string) {
    const options = (services || []).filter((item) => item.kind === kind && (!item.uses || key === "text_connection")), chosen = options.find((item) => item.id === form[key]), down = chosen && !(chosen.enabled && chosen.check_status === "ok");
    return <SettingsRow title={title} note={down ? <span className="settings-warning">这个服务现在不可用，会先用其他可用的服务。</span> : note}><AppSelect aria-label={title} value={services ? chosen ? form[key] : "" : form[key]} disabled={!services} onChange={(event) => change(key, event.target.value)}><option value="">自动选择可用的服务</option>{options.map((item) => <option key={item.id} value={item.id}>{item.name + " · " + item.model}</option>)}</AppSelect></SettingsRow>;
  }
  return <SettingsPage title="制作默认值" note="新建内容时先填好这些，制作时仍可以单独改。已有的内容不受影响。">
    {!canManage && <p className="settings-hint">默认值由负责人修改。</p>}
    <form className="settings-form" onSubmit={submit}><fieldset disabled={!canManage || task.busy}>
      <SettingsGroup title="默认模型">
        {service("text_connection", "api_key", "语言模型", "剧本、分镜、画板卡片和 Agent")}
        {service("voice_connection", "voice", "语音合成模型", "AI 配音")}
        {service("video_connection", "ark_video", "视频生成模型", "AI 镜头和整组镜头")}
        <div className="settings-foot">列表里没有想用的模型？<Link href="/settings/models">去接入模型服务</Link></div>
      </SettingsGroup>
      <SettingsGroup title="画面">
        <SettingsRow title="画幅" note="横屏 16:9，竖屏 9:16"><AppSelect aria-label="画幅" value={form.ratio} onChange={(event) => change("ratio", event.target.value as StudioDefaults["ratio"])}>{ratios.map((value) => <option key={value}>{value}</option>)}</AppSelect></SettingsRow>
        <SettingsRow title="分辨率" note="越高费用越高"><AppSelect aria-label="分辨率" value={form.resolution} onChange={(event) => change("resolution", event.target.value as StudioDefaults["resolution"])}>{resolutions.map((value) => <option key={value}>{value}</option>)}</AppSelect></SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="剧本">
        <SettingsRow title="视频时长" note="5 到 60 秒"><span className="settings-unit"><input aria-label="视频时长" type="number" required min={5} max={60} value={form.script_seconds || ""} onChange={(event) => change("script_seconds", Number(event.target.value))} />秒</span></SettingsRow>
        <SettingsRow title="风格" wide><textarea aria-label="剧本风格" required rows={2} maxLength={200} value={form.script_style} onChange={(event) => change("script_style", event.target.value)} /></SettingsRow>
        <SettingsRow title="目标观众" note="选填" wide><input aria-label="目标观众" maxLength={200} placeholder="例如，3–6 岁儿童和家长" value={form.script_audience} onChange={(event) => change("script_audience", event.target.value)} /></SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="分镜">
        <SettingsRow title="镜头数" note="1 到 12 个"><span className="settings-unit"><input aria-label="镜头数" type="number" required min={1} max={12} value={form.board_shots || ""} onChange={(event) => change("board_shots", Number(event.target.value))} />个</span></SettingsRow>
        <SettingsRow title="画面风格" wide><textarea aria-label="分镜画面风格" required rows={2} maxLength={500} value={form.board_style} onChange={(event) => change("board_style", event.target.value)} /></SettingsRow>
      </SettingsGroup>
      {canManage && <div className="settings-save"><Button type="submit" disabled={!dirty || task.busy}>保存</Button>{dirty && <Button type="button" variant="ghost" onClick={() => setForm(defaults)}>放弃修改</Button>}{task.note}</div>}
    </fieldset></form>
  </SettingsPage>;
}

function useSystem() {
  const task = useTask(), [info, setInfo] = useState<SystemInfo | null>(null);
  useEffect(() => { void task.run(async () => setInfo(await send("/api/settings/system", "GET"))); }, []);
  return { info, status: task.note || (!info && <p className="settings-hint">正在读取…</p>) };
}
export function McpPanel() {
  const { profile } = useStudio();
  const { info, status } = useSystem();
  return <SettingsPage title="MCP 接入" note="让 Claude、Codex 等 AI 客户端把写好的剧本和素材直接送进工作台。导入不调用模型，不产生费用。">
    {profile.hosted ? <p className="settings-hint">这个工作室还不支持 MCP 接入。</p> : status}{!profile.hosted && info && <><SettingsGroup>
      <SettingsRow title="状态" note={info.mcp.ready ? "已经可以接收导入" : "还没有配置接入令牌"}><span className="settings-state" data-on={info.mcp.ready}>{info.mcp.ready ? "已就绪" : "未配置"}</span></SettingsRow>
      <SettingsRow title="导入记录" note={info.mcp.last_import_at ? "最近一次 " + timeAgo(info.mcp.last_import_at) : "还没有导入过"}><span>{info.mcp.imports} 次</span></SettingsRow>
    </SettingsGroup>
    <SettingsGroup title={info.mcp.ready ? "接到新的 AI 客户端" : "怎么配置"}>
      <SettingsRow title="1. 生成配置" note="在项目根目录运行，会生成令牌和 mcp.local.json。已经有令牌时会保留。" wide><Command text="node mcp/setup.mjs" /></SettingsRow>
      <SettingsRow title="2. 重启工作台" note="令牌从环境变量读取，重启后生效。Docker 用下面的命令；自己启动时，需要带上 .pippali-mcp.env 里的变量。" wide><Command text="docker compose up --build" /></SettingsRow>
      <SettingsRow title="3. 加到 AI 客户端" note="把 mcp.local.json 的内容加进客户端的 MCP 配置。文件里不含令牌。" />
    </SettingsGroup></>}
  </SettingsPage>;
}

const size = (bytes: number) => bytes < 1024 * 1024 ? Math.ceil(bytes / 1024) + " KB" : bytes < 1024 ** 3 ? (bytes / 1024 ** 2).toFixed(1) + " MB" : (bytes / 1024 ** 3).toFixed(2) + " GB";
export function StoragePanel() {
  const { profile } = useStudio(), upgrade = useUpgrade();
  const { info, status } = useSystem();
  return <SettingsPage title="存储与备份" note={profile.hosted ? "项目、素材和成片都只保存在这个工作室里，其他工作室看不到。" : "项目、素材和成片都保存在运行工作台的这台机器上。"}>
    {status}{info && <><SettingsGroup title={"已用 " + size(info.sizes.database + info.sizes.assets + info.sizes.other) + (info.limit ? "，共 " + info.limit + " GB" : "")}>
      <SettingsRow title="素材库" note={info.assets + " 个素材" + (info.trash ? "，回收站里还有 " + info.trash + " 个" : "")}><span>{size(info.sizes.assets)}</span></SettingsRow>
      <SettingsRow title="制作任务和交付包" note="成片、缓存、logo 等文件"><span>{size(info.sizes.other)}</span></SettingsRow>
      <SettingsRow title="数据库" note="项目、画板、剧本、账本和设置"><span>{size(info.sizes.database)}</span></SettingsRow>
      {upgrade && <SettingsRow title="需要更多空间" note={upgrade.name + "方案共 " + info.limit + " GB"}><UpgradeButton /></SettingsRow>}
    </SettingsGroup>
    {!profile.hosted && <SettingsGroup title="备份">
      <SettingsRow title="数据文件夹" note="先停掉工作台，再把整个文件夹复制一份。恢复时放回原位。" wide><Command text={info.directory} /></SettingsRow>
      <SettingsRow title="不要漏掉隐藏文件" note={<>里面的 <code>.vault-key</code> 用来解开已保存的 API 密钥。丢了它，所有模型服务都要重新填密钥。备份里有这个文件，请不要发给别人。</>} />
    </SettingsGroup>}</>}
  </SettingsPage>;
}
