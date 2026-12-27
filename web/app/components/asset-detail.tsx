"use client";
import { useEffect, useState } from "react";
import { Download, Trash2, Undo2, X } from "lucide-react";
import type { Asset, AssetUsage, ShotAssetUsage, VoiceAssetUsage } from "../../lib/asset-types";
import type { ProjectOption } from "../../lib/project-types";
import { fileSize, kindLabels } from "./asset-picker";
import { tagsFrom } from "./asset-upload";
import { ProjectSelector } from "./project-context";
import { Button } from "./ui/button";

type Import = { id: string; script_id: string | null; version_id: string | null; source_note: string; name: string; created_at: number };
type Detail = { asset: Asset; usage: AssetUsage[]; voice_usage?: VoiceAssetUsage[]; shot_usage?: ShotAssetUsage[]; imports?: Import[]; canvases?: { id: string; title: string }[]; projects: ProjectOption[] };
const json = { "Content-Type": "application/json" };
async function api<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, { ...init, cache: "no-store" }); const value = await response.json(); if (!response.ok) throw new Error(value.error || "素材操作失败"); return value; }

export function AssetDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: (message: string, removed?: boolean) => void }) {
  const [data, setData] = useState<Detail | null>(null), [reload, setReload] = useState(0);
  const [category, setCategory] = useState(""), [tags, setTags] = useState(""), [joinProject, setJoinProject] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    const controller = new AbortController(); setError("");
    api<Detail>("/api/assets/" + id, { signal: controller.signal }).then((value) => { if (!controller.signal.aborted) { setData(value); setCategory(value.asset.category); setTags(value.asset.tags.join(", ")); } })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [id, reload]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("[role=dialog],[role=listbox]")) onClose(); };
    window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  async function act(request: () => Promise<unknown>, message: string, removed = false) {
    setBusy(true); setError("");
    try { await request(); onChanged(message, removed); if (!removed) setReload((value) => value + 1); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); setConfirmDelete(false); }
  }
  const asset = data?.asset, src = "/api/assets/" + id + "/file";
  const usage = data?.usage || [], voices = data?.voice_usage || [], shots = data?.shot_usage || [], imports = data?.imports || [], canvases = data?.canvases || [], projects = data?.projects || [];
  const usageCount = usage.length + voices.length + shots.length + imports.length + canvases.length;
  const locked = usage.length || voices.length || shots.length || projects.length || canvases.length || imports.some((item) => item.script_id);
  const dirty = !!asset && (category !== asset.category || tagsFrom(tags).join() !== asset.tags.join());
  return <aside className="library-detail glass-surface" aria-label="素材详情">
    <div className="library-detail-head"><span>{asset ? kindLabels[asset.kind] : "素材详情"}</span><Button variant="ghost" size="icon-sm" aria-label="关闭素材详情" onClick={onClose}><X aria-hidden="true" /></Button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!data && !error && <p className="library-hint" role="status">正在读取素材…</p>}
    {asset && <>
      {!asset.deleted_at && asset.kind !== "document" && <div className="library-preview" data-kind={asset.kind}>{asset.kind === "image" ? <a href={src} target="_blank" rel="noreferrer" aria-label="查看原图"><img src={src} alt={asset.name} /></a> : asset.kind === "video" ? <video key={id} src={src} controls preload="metadata" /> : <audio key={id} src={src} controls preload="metadata" />}</div>}
      <h2>{asset.name}</h2>
      <p className="library-hint">{fileSize(asset.bytes)} · {new Date(asset.created_at).toLocaleString("zh-CN")} 收录</p>
      {asset.deleted_at ? <Button disabled={busy} onClick={() => act(() => api("/api/assets/" + id, { method: "PATCH", headers: json, body: JSON.stringify({ restore: true }) }), "素材已恢复。", true)}><Undo2 data-icon="inline-start" aria-hidden="true" />恢复素材</Button> : <>
        <div className="library-detail-actions"><Button asChild variant="outline" size="sm"><a href={src + "?download=1"}><Download data-icon="inline-start" aria-hidden="true" />下载</a></Button>
          {(asset.kind === "video" || asset.kind === "audio") && <Button asChild variant="outline" size="sm"><a href={"/video?asset=" + id}>用于视频成片</a></Button>}
          {(asset.kind === "video" || asset.kind === "image") && <Button asChild variant="outline" size="sm"><a href={"/?asset=" + id}>{asset.kind === "image" ? "用作动作帧参考" : "用于动作帧"}</a></Button>}</div>
        <section><h3>整理</h3><fieldset disabled={busy}><label>分类<input maxLength={40} value={category} onChange={(event) => setCategory(event.target.value)} /></label><label>标签<input placeholder="用逗号分隔" value={tags} onChange={(event) => setTags(event.target.value)} /></label>
          {dirty && <Button type="button" size="sm" onClick={() => act(() => api("/api/assets/" + id, { method: "PATCH", headers: json, body: JSON.stringify({ category, tags: tagsFrom(tags) }) }), "分类和标签已保存。")}>保存</Button>}</fieldset></section>
        <section><h3>所属项目</h3>{projects.length > 0 && <div className="library-links">{projects.map((project) => <a key={project.id} href={"/projects/" + project.id}>{project.name}</a>)}</div>}
          <div className="library-join"><ProjectSelector label="加入项目" emptyLabel="选择项目" value={joinProject} onChange={setJoinProject} disabled={busy} />{joinProject && <Button type="button" size="sm" disabled={busy} onClick={() => act(async () => { await api("/api/projects/" + joinProject + "/links", { method: "POST", headers: json, body: JSON.stringify({ asset_ids: [id] }) }); setJoinProject(""); }, "素材已加入项目。")}>加入</Button>}</div></section>
      </>}
      <details className="library-usage"><summary>使用记录<span>{usageCount}</span></summary><div className="library-links">
        {!usageCount && <p className="library-hint">还没有被使用过。</p>}
        {canvases.map((item) => <a key={item.id} href={"/canvas?board=" + item.id}>画板 · {item.title}</a>)}
        {imports.map((item) => item.script_id ? <a key={item.id} href={"/scripts?script=" + item.script_id + "&version=" + item.version_id}>导入剧本 · {item.name}</a> : <p key={item.id} className="library-hint">{item.source_note || "外部导入"} · {item.name}</p>)}
        {shots.map((item) => <div key={item.shot_job_id}><a href={"/shots?shot=" + item.shot_job_id}>AI 镜头 · 镜头 {item.shot_number}</a><a href={"/storyboards?board=" + item.source_board_id + "&version=" + item.source_version_id}><small>来源分镜</small></a></div>)}
        {voices.map((item) => <div key={item.voice_job_id}><a href={"/voices?voice=" + item.voice_job_id}>AI 配音 · 镜头 {item.shot_number} {item.role === "narration" ? "旁白" : "对白"}</a><a href={"/storyboards?board=" + item.source_board_id + "&version=" + item.source_version_id}><small>来源分镜</small></a></div>)}
        {usage.map((item) => { const href = (item.workflow_kind === "video" ? "/video" : "/") + "?run=" + item.run_id; return <div key={item.run_id}><a href={href}>任务 · {item.source_name}</a>{item.versions.map((version) => <a key={version.revision} href={href + "&version=" + version.revision}><small>{new Date(version.created_at).toLocaleString("zh-CN")} · {version.approved_at ? "已交付" : "待审核"}</small></a>)}</div>; })}
      </div></details>
      {!asset.deleted_at && (locked ? <p className="library-hint">已被项目或任务引用，不能删除。</p> : confirmDelete ? <div className="library-detail-actions"><Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => act(() => api("/api/assets/" + id, { method: "DELETE", headers: json }), "素材已移入回收站，可以恢复。", true)}>确认移入回收站</Button><Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>取消</Button></div> : <Button type="button" variant="ghost" size="sm" className="library-delete" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 data-icon="inline-start" aria-hidden="true" />删除素材</Button>)}
    </>}
  </aside>;
}
