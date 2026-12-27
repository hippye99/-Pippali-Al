"use client";
import { useParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, Film, Images, Layers, Pencil, Plus } from "lucide-react";
import type { Project, ProjectSummary } from "../../../lib/project-types";
import { projectKindLabels } from "../../components/project-context";
import { TaskList } from "../../components/tasks";
import { Ledger } from "../../components/billing";
import { BatchList } from "../../components/batches";
import { ProjectDeliveries } from "../../components/project-deliveries";
import { ProjectDialog } from "../../components/project-dialog";
import { AssociateTasks, ProjectAssets, ProjectOverview, ProjectVersions } from "../../components/project-panels";
import { ProjectScripts } from "../../components/project-scripts";
import { ProjectVoices } from "../../components/project-voices";
import { ProjectShots } from "../../components/project-shots";
import { Button } from "../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";

type Overview = { project: Project; summary: ProjectSummary };
type View = { value: string; label: string; content: ReactNode };
const tabNames = ["overview", "creation", "tasks", "assets", "delivery", "ledger"];
async function read(path: string, signal: AbortSignal) { const response = await fetch(path, { signal, cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "项目载入失败"); return data as Overview; }

// 页签里再分几类内容时用的小切换，一次只看一类
function Views({ views, actions }: { views: View[]; actions?: ReactNode }) {
  const [active, setActive] = useState(views[0].value);
  return <><div className="tab-bar"><div className="page-filter" role="group" aria-label="切换内容">{views.map((view) => <button type="button" key={view.value} aria-pressed={view.value === active} onClick={() => setActive(view.value)}>{view.label}</button>)}</div>{actions}</div>{views.find((view) => view.value === active)?.content}</>;
}

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>(), path = "/api/projects/" + id;
  const [overview, setOverview] = useState<Overview | null>(null), [reload, setReload] = useState(0), [tab, setTab] = useState("overview"), [visited, setVisited] = useState<string[]>([]);
  const [editing, setEditing] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  useEffect(() => {
    const query = new URLSearchParams(window.location.search), wanted = query.get("tab") || "";
    const next = window.location.hash === "#ledger" ? "ledger" : window.location.hash === "#project-deliveries" || query.get("delivery") ? "delivery" : tabNames.includes(wanted) ? wanted : "overview";
    setTab(next); setVisited([next]);
  }, [id]);
  useEffect(() => {
    const controller = new AbortController(); setError("");
    read(path, controller.signal).then((data) => { if (!controller.signal.aborted) setOverview(data); }).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [path, reload]);
  const summary = overview?.summary, active = !!summary && ["queued", "running", "waiting_remote"].some((state) => summary.states[state] > 0);
  useEffect(() => {
    if (!active) return; const controller = new AbortController();
    const timer = setInterval(() => { read(path, controller.signal).then((data) => { if (!controller.signal.aborted) setOverview(data); }).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); }); }, 2000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [active, path]);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => setMessage(""), 8000); return () => clearTimeout(timer); }, [message]);
  function open(next: string) { setTab(next); setVisited((old) => old.includes(next) ? old : [...old, next]); window.history.replaceState(window.history.state, "", "/projects/" + id + (next === "overview" ? "" : "?tab=" + next)); }
  function changed(text: string) { setMessage(text); setReload((value) => value + 1); }
  if (!overview || !summary) return <main><a className="page-back" href="/projects"><ChevronLeft aria-hidden="true" />项目</a>{error ? <p className="error" role="alert">{error}</p> : <p className="page-empty" role="status">正在载入项目…</p>}</main>;
  const { project } = overview, video = project.kind !== "game_frames", frames = project.kind !== "video", refreshKey = JSON.stringify(summary) + reload;
  const panels: { value: string; label: string; count?: number; content: ReactNode }[] = [
    { value: "overview", label: "概览", content: <ProjectOverview project={project} summary={summary} onOpenTasks={() => open("tasks")} /> },
    ...(video ? [{ value: "creation", label: "剧本与镜头", content: <Views views={[{ value: "script", label: "剧本", content: <ProjectScripts projectId={id} /> }, { value: "storyboard", label: "分镜", content: <ProjectScripts key="storyboard" projectId={id} kind="storyboard" /> }, { value: "voice", label: "配音", content: <ProjectVoices projectId={id} /> }, { value: "shot", label: "镜头", content: <ProjectShots projectId={id} /> }]} /> }] : []),
    { value: "tasks", label: "制作任务", count: summary.task_count, content: <Views actions={<AssociateTasks project={project} onChanged={changed} />} views={[{ value: "task", label: "任务", content: <TaskList projectId={id} refreshKey={refreshKey} newTaskHref={video ? "/video?project=" + id : "/frames?project=" + id} /> }, { value: "batch", label: "批次", content: <BatchList projectId={id} refreshKey={String(reload)} newKind={project.kind} /> }, { value: "version", label: "版本", content: <ProjectVersions projectId={id} refresh={refreshKey} /> }]} /> },
    { value: "assets", label: "素材", count: summary.asset_count, content: <ProjectAssets project={project} refresh={summary.asset_count + ":" + reload} onChanged={changed} /> },
    { value: "delivery", label: "交付", content: <ProjectDeliveries projectId={id} refreshKey={refreshKey} /> },
    { value: "ledger", label: "账本", content: <Ledger projectId={id} refreshKey={refreshKey} /> },
  ];
  const current = panels.some((panel) => panel.value === tab) ? tab : "overview";
  return <main className="project-page">
    <a className="page-back" href="/projects"><ChevronLeft aria-hidden="true" />项目</a>
    <div className="page-bar"><h1>{project.name}</h1><Button variant="ghost" size="icon-sm" aria-label="编辑项目信息" title="编辑项目信息" onClick={() => setEditing(true)}><Pencil aria-hidden="true" /></Button><span className="page-bar-space" />
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline">新建任务<ChevronDown data-icon="inline-end" aria-hidden="true" /></Button></DropdownMenuTrigger><DropdownMenuContent>
        {video && <DropdownMenuItem asChild><a href={"/video?project=" + id}><Film aria-hidden="true" />视频成片</a></DropdownMenuItem>}{video && <DropdownMenuItem asChild><a href={"/batches/video?project=" + id}><Layers aria-hidden="true" />视频成片批次</a></DropdownMenuItem>}
        {frames && <DropdownMenuItem asChild><a href={"/frames?project=" + id}><Images aria-hidden="true" />游戏动作帧</a></DropdownMenuItem>}{frames && <DropdownMenuItem asChild><a href={"/batches?project=" + id}><Layers aria-hidden="true" />动作帧批次</a></DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
      <Button asChild><a href={"/canvas?project=" + id}><Plus data-icon="inline-start" aria-hidden="true" />新建画板</a></Button></div>
    <p className="page-meta"><span>{projectKindLabels[project.kind]}</span>{project.description}</p>
    {message && <p className="page-notice" role="status">{message}</p>}{error && <p className="error" role="alert">{error}</p>}
    <Tabs value={current} onValueChange={open}><TabsList variant="line" className="page-tabs">{panels.map((panel) => <TabsTrigger key={panel.value} value={panel.value}>{panel.label}{!!panel.count && <small>{panel.count}</small>}</TabsTrigger>)}</TabsList>
      {/* 看过的页签留着不卸载，切走再回来时填到一半的交付表单还在 */}
      {panels.map((panel) => (panel.value === current || visited.includes(panel.value)) && <TabsContent key={panel.value} value={panel.value} forceMount hidden={panel.value !== current}>{panel.content}</TabsContent>)}</Tabs>
    <ProjectDialog open={editing} onOpenChange={setEditing} project={project} onSaved={() => changed("项目信息已保存。")} />
  </main>;
}
