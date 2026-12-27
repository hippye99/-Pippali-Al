"use client";
import { useCallback, useEffect, useState } from "react";
import { Film, Images, Plus } from "lucide-react";
import type { StudioOverview, StudioTask } from "../../lib/studio-types";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";
import { ProjectDialog } from "./project-dialog";
import { projectKindLabels } from "./project-context";
import { StudioStatus } from "./studio-status";
import { NewProduction } from "./studio-shell";
import { BoardGrid, ProjectThumb, timeAgo } from "./thumbs";

function TaskRow({ task }: { task: StudioTask }) {
  const [failed, setFailed] = useState(false), Icon = task.workflow_kind === "video" ? Film : Images;
  return <a className="home-task" href={(task.workflow_kind === "video" ? "/video" : "/frames") + "?run=" + task.id}>
    <span className="home-task-thumb">{task.workflow_kind === "game_frames" && task.revision && !failed ? <img loading="lazy" src={"/api/runs/" + task.id + "/preview?revision=" + task.revision} alt="" onError={() => setFailed(true)} /> : <Icon aria-hidden="true" />}</span>
    <span className="home-task-title"><strong>{task.source_name}</strong><small>{task.project_name || "未归项目"} · {timeAgo(task.queued_at)}</small></span><StudioStatus state={task.state} /></a>;
}

export default function StudioHome() {
  const [data, setData] = useState<StudioOverview | null>(null), [error, setError] = useState(""), [tab, setTab] = useState<"pending" | "recent" | "">(""), [creating, setCreating] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try { const response = await fetch("/api/studio", { cache: "no-store", signal }); const value = await response.json(); if (!response.ok) throw new Error(value.error || "暂时无法载入工作室"); if (!signal?.aborted) { setData(value); setError(""); } }
    catch (failure) { if (!signal?.aborted) setError((failure as Error).message); }
  }, []);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); const focus = () => void load(controller.signal); window.addEventListener("focus", focus); return () => { controller.abort(); window.removeEventListener("focus", focus); }; }, [load]);
  const processing = (data?.states.queued || 0) + (data?.states.running || 0) + (data?.states.waiting_remote || 0);
  useEffect(() => { if (!processing) return; const controller = new AbortController(), timer = setInterval(() => void load(controller.signal), 5000); return () => { controller.abort(); clearInterval(timer); }; }, [processing, load]);
  const pendingCount = (data?.states.awaiting_review || 0) + (data?.states.failed || 0) + (data?.states.awaiting_cost_approval || 0);
  // 没手动切换时：有待处理就先看待处理，否则看最近任务
  const view = tab || (pendingCount ? "pending" : "recent"), tasks = data ? (view === "pending" ? data.pending : data.recent).slice(0, 6) : [];
  return <main className="home">
    <div className="page-bar"><h1>接着上次的灵感。</h1><span className="page-bar-space" /><NewProduction /></div>
    {error && <p className="error" role="alert">{error}<Button variant="ghost" size="sm" onClick={() => load()}>重新载入</Button></p>}
    {!data && !error && <div className="cover-grid" aria-label="正在载入工作台">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-44 w-full" />)}</div>}
    {data && <>
      <section aria-label="最近画板"><div className="section-heading"><h2>最近画板</h2></div><BoardGrid boards={data.boards} newHref="/canvas" /></section>
      <div className="home-columns">
        <section aria-label="最近项目"><div className="section-heading"><h2>最近项目</h2><a href="/projects">全部项目</a></div>
          <div className="home-projects">{data.projects.map((project) => <a key={project.id} className="home-project glass-surface" href={"/projects/" + project.id}><ProjectThumb cover={project.cover} /><span><strong title={project.name}>{project.name}</strong><small>{projectKindLabels[project.kind]}{project.task_count ? " · 已交付 " + project.approved_count + "/" + project.task_count : ""}</small></span></a>)}
            {data.projects.length < 4 && <button type="button" className="home-project home-project-new" onClick={() => setCreating(true)}><Plus aria-hidden="true" />新建项目</button>}</div></section>
        <section aria-label="制作任务"><div className="section-heading"><h2>制作任务{!!processing && <small>{processing} 个制作中</small>}</h2><div className="page-filter" role="group" aria-label="任务范围"><button type="button" aria-pressed={view === "pending"} onClick={() => setTab("pending")}>待处理{!!pendingCount && " " + pendingCount}</button><button type="button" aria-pressed={view === "recent"} onClick={() => setTab("recent")}>最近</button></div></div>
          <div className="home-tasks glass-surface">{tasks.map((task) => <TaskRow key={task.id} task={task} />)}{!tasks.length && <p className="library-hint">{view === "pending" ? "没有等你处理的任务。" : "还没有制作任务。"}</p>}</div></section>
      </div>
    </>}
    <ProjectDialog open={creating} onOpenChange={setCreating} onSaved={(project) => window.location.assign("/projects/" + project.id)} />
  </main>;
}
