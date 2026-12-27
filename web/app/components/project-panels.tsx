"use client";
import { useEffect, useRef, useState } from "react";
import { Link2, Plus, Upload, X } from "lucide-react";
import type { Asset, AssetList } from "../../lib/asset-types";
import type { Project, ProjectKind, ProjectSummary, ProjectVersion } from "../../lib/project-types";
import type { BoardCard } from "../../lib/studio-types";
import { AppCheckbox } from "./form-controls";
import { AssetPicker, fileSize } from "./asset-picker";
import { projectKindLabels } from "./project-context";
import { AssetThumb, BoardGrid } from "./thumbs";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

const stateLabels: Record<string, string> = { awaiting_cost_approval: "待费用批准", queued: "排队中", running: "处理中", waiting_remote: "等待远端", awaiting_review: "待审核", approved: "已交付", cancelled: "已取消", failed: "处理失败" };
async function api<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, { ...init, cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "项目操作失败"); return data; }
const links = (projectId: string, method: "POST" | "DELETE", body: object) => api("/api/projects/" + projectId + "/links", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// 分页列表：刷新、翻页、取消旧请求
function usePages<T>(url: string, key: string, refresh: unknown) {
  const [rows, setRows] = useState<T[] | null>(null), [cursor, setCursor] = useState<string | null>(null), [busy, setBusy] = useState(true), [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController(); request.current = controller; setBusy(true); setError("");
    api<Record<string, unknown>>(url, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) { setRows(data[key] as T[]); setCursor(data.next_cursor as string | null); } })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [url, key, refresh]);
  async function more() {
    const signal = request.current?.signal; setBusy(true);
    try { const data = await api<Record<string, unknown>>(url + (url.includes("?") ? "&" : "?") + "before=" + cursor, { signal }); if (!signal?.aborted) { setRows((old) => [...(old || []), ...data[key] as T[]]); setCursor(data.next_cursor as string | null); } }
    catch (failure) { if (!signal?.aborted) setError((failure as Error).message); } finally { if (!signal?.aborted) setBusy(false); }
  }
  return { rows, cursor, busy, error, more };
}

function VersionRows({ versions }: { versions: ProjectVersion[] }) {
  return <div className="version-rows">{versions.map((version) => {
    const base = "/api/runs/" + version.run_id, workbench = (version.workflow_kind === "video" ? "/video" : "/") + "?run=" + version.run_id + "&version=" + version.revision;
    return <article key={version.run_id + version.revision}><div className="version-title"><strong>{version.source_name}</strong><span>{version.approved_at ? "已交付" : "未交付"}</span></div>
      <p>{new Date(version.created_at).toLocaleString("zh-CN")} · {version.result.duration.toFixed(2)} 秒{version.result.frames != null ? " · " + version.result.frames + " 帧" : " · " + version.result.clip_count + " 个镜头"}</p>{version.reason && <p className="version-reason">{version.reason}</p>}
      <div className="version-actions"><a href={workbench}>查看此版本</a>{version.approved_at != null && <>{version.workflow_kind === "video" && <a href={base + "/movie?revision=" + version.revision}>下载 MP4</a>}<a href={base + "/download?revision=" + version.revision}>下载交付包 ZIP</a></>}</div></article>;
  })}</div>;
}

export function ProjectOverview({ project, summary, onOpenTasks }: { project: Project; summary: ProjectSummary; onOpenTasks: () => void }) {
  const boards = usePages<BoardCard>("/api/canvases?thumbnails=1&project=" + project.id, "canvases", 0);
  const total = summary.task_count - (summary.states.cancelled || 0), approved = summary.states.approved || 0;
  return <div className="project-overview">
    {!!summary.task_count && <button type="button" className="project-strip glass-surface" onClick={onOpenTasks} aria-label="查看制作任务"><span className="project-strip-label"><strong>已交付 {approved} / {total}</strong><progress aria-label="当前任务交付进度" value={approved} max={total || 1} /></span>{Object.entries(summary.states).filter(([state]) => state !== "approved").map(([state, count]) => <span key={state} className="project-strip-state" data-state={state}>{stateLabels[state] || state}<b>{count}</b></span>)}</button>}
    <section aria-label="项目画板"><div className="section-heading"><h2>画板</h2></div>{boards.error ? <p className="error" role="alert">{boards.error}</p> : boards.rows && <BoardGrid boards={boards.rows} newHref={boards.rows.length ? undefined : "/canvas?project=" + project.id} />}</section>
  </div>;
}

export function ProjectVersions({ projectId, refresh }: { projectId: string; refresh: string }) {
  const { rows, cursor, busy, error, more } = usePages<ProjectVersion>("/api/projects/" + projectId + "/versions", "versions", refresh);
  return <section className="panel project-versions" aria-label="项目版本">{error && <p className="error" role="alert">{error}</p>}{rows && <VersionRows versions={rows} />}
    {!busy && rows && !rows.length && <p className="empty-tasks">任务完成后，生成的版本会显示在这里。</p>}{!rows && busy && <p className="empty-tasks" role="status">正在载入版本…</p>}{cursor && <button className="text-button more-tasks" disabled={busy} onClick={more}>加载更多版本</button>}</section>;
}

export function ProjectAssets({ project, refresh, onChanged }: { project: Project; refresh: string; onChanged: (message: string) => void }) {
  const { rows, cursor, busy, error, more } = usePages<Asset>("/api/assets?project=" + project.id, "assets", refresh);
  const [open, setOpen] = useState(false), [chosen, setChosen] = useState<Asset[]>([]), [saving, setSaving] = useState(false), [failure, setFailure] = useState("");
  async function change(method: "POST" | "DELETE", ids: string[], message: string) {
    setSaving(true); setFailure(""); try { await links(project.id, method, { asset_ids: ids }); setOpen(false); setChosen([]); onChanged(message); } catch (value) { setFailure((value as Error).message); } finally { setSaving(false); }
  }
  return <section aria-label="项目素材">
    <div className="tab-bar"><Button variant="outline" size="sm" asChild><a href={"/assets?project=" + project.id}><Upload data-icon="inline-start" aria-hidden="true" />在素材库中管理</a></Button><Button size="sm" onClick={() => setOpen(true)}><Plus data-icon="inline-start" aria-hidden="true" />从素材库添加</Button></div>
    {(error || failure && !open) && <p className="error" role="alert">{error || failure}</p>}
    <div className="library-grid" aria-busy={busy}>{rows?.map((asset) => <div className="library-item" key={asset.id}><a href={"/assets?project=" + project.id + "&asset=" + asset.id}><AssetThumb asset={asset} /><strong title={asset.name}>{asset.name}</strong><small>{fileSize(asset.bytes)} · {asset.category}</small></a><button type="button" className="library-item-remove" disabled={saving} aria-label={"移出项目 " + asset.name} title="移出项目（原文件保留在素材库）" onClick={() => change("DELETE", [asset.id], "素材已移出项目，原文件保留在素材库。")}><X aria-hidden="true" /></button></div>)}</div>
    {!busy && rows && !rows.length && <p className="page-empty">项目里还没有素材。从素材库添加，或在制作任务里上传，都会归到这里。</p>}
    {cursor && <Button variant="outline" className="page-more" disabled={busy} onClick={more}>加载更多</Button>}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="studio-dialog"><DialogHeader><DialogTitle>从素材库添加</DialogTitle><DialogDescription>每次最多 24 个。</DialogDescription></DialogHeader>
      <AssetPicker defaultOpen label="选择素材" kinds={["video", "image", "audio", "document"]} selected={chosen} disabled={saving} onChange={setChosen} />{failure && <p className="error" role="alert">{failure}</p>}
      <div className="dialog-actions"><Button variant="ghost" onClick={() => setOpen(false)}>取消</Button><Button disabled={saving || !chosen.length || chosen.length > 24} onClick={() => change("POST", chosen.map((asset) => asset.id), "素材已加入项目。")}>加入 {chosen.length || ""}</Button></div></DialogContent></Dialog>
  </section>;
}

type TaskChoice = { id: string; source_name: string; workflow_kind: string };
function TaskChoices({ project, onDone }: { project: Project; onDone: () => void }) {
  const [search, setSearch] = useState(""), [query, setQuery] = useState(""), [chosen, setChosen] = useState<string[]>([]), [saving, setSaving] = useState(false), [failure, setFailure] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQuery(search), 150); return () => clearTimeout(timer); }, [search]);
  const { rows, cursor, busy, error, more } = usePages<TaskChoice>("/api/runs?" + new URLSearchParams({ project: "none", q: query, ...(project.kind === "mixed" ? {} : { kind: project.kind }) }), "runs", 0);
  async function submit() { setSaving(true); setFailure(""); try { await links(project.id, "POST", { run_ids: chosen }); onDone(); } catch (value) { setFailure((value as Error).message); setSaving(false); } }
  return <><label>搜索任务<input type="search" value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)} /></label>
    <fieldset disabled={saving} className="project-task-choices">{rows?.map((task) => <label key={task.id}><AppCheckbox checked={chosen.includes(task.id)} onChange={(event) => setChosen((old) => event.target.checked ? [...old, task.id] : old.filter((value) => value !== task.id))} /><span>{task.source_name}<small>{projectKindLabels[task.workflow_kind as ProjectKind]}</small></span></label>)}</fieldset>
    {busy && <p className="library-hint">正在载入任务…</p>}{!busy && rows && !rows.length && <p className="library-hint">没有未归项目的任务。</p>}{cursor && <Button variant="ghost" size="sm" disabled={busy} onClick={more}>加载更多</Button>}{(error || failure) && <p className="error" role="alert">{error || failure}</p>}
    <div className="dialog-actions"><Button disabled={saving || !chosen.length || chosen.length > 24} onClick={submit}>关联所选任务</Button></div></>;
}
export function AssociateTasks({ project, onChanged }: { project: Project; onChanged: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}><Button variant="ghost" size="sm" onClick={() => setOpen(true)}><Link2 data-icon="inline-start" aria-hidden="true" />关联已有任务</Button>
    <DialogContent className="studio-dialog"><DialogHeader><DialogTitle>关联已有任务</DialogTitle><DialogDescription>把还没归到项目的任务放进来，版本和费用会一起计入。每次最多 24 个。</DialogDescription></DialogHeader><TaskChoices project={project} onDone={() => { setOpen(false); onChanged("任务已关联，已有版本和费用已计入项目。"); }} /></DialogContent></Dialog>;
}
