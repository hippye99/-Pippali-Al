"use client";
import { useEffect, useRef, useState } from "react";
import { FolderPlus, Plus, Search } from "lucide-react";
import type { ProjectCard } from "../../lib/project-types";
import { projectKindLabels } from "../components/project-context";
import { ProjectDialog } from "../components/project-dialog";
import { ProjectThumb } from "../components/thumbs";
import { Button } from "../components/ui/button";

const filters = [{ value: "", label: "全部" }, { value: "video", label: "视频" }, { value: "game_frames", label: "动作帧" }, { value: "mixed", label: "综合" }];
export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectCard[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [search, setSearch] = useState(""), [filter, setFilter] = useState(""), [loading, setLoading] = useState(true), [error, setError] = useState(""), [creating, setCreating] = useState(false);
  const request = useRef<AbortController | null>(null), url = "/api/projects?" + new URLSearchParams({ q: search, kind: filter });
  async function read(target: string, signal?: AbortSignal) { const response = await fetch(target, { signal, cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "项目载入失败"); return data as { projects: ProjectCard[]; next_cursor: string | null }; }
  useEffect(() => {
    const controller = new AbortController(); request.current = controller; setLoading(true); setError("");
    const timer = setTimeout(() => { read(url, controller.signal).then((data) => { if (!controller.signal.aborted) { setProjects(data.projects); setCursor(data.next_cursor); } })
      .catch((failure: Error) => { if (!controller.signal.aborted) { setProjects([]); setCursor(null); setError(failure.message); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); }); }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url]);
  async function more() {
    const signal = request.current?.signal; setLoading(true);
    try { const data = await read(url + "&before=" + cursor, signal); if (!signal?.aborted) { setProjects((old) => [...old, ...data.projects]); setCursor(data.next_cursor); } }
    catch (failure) { if (!signal?.aborted) setError((failure as Error).message); } finally { if (!signal?.aborted) setLoading(false); }
  }
  return <main>
    <div className="page-bar"><h1>项目</h1><label className="page-search"><Search aria-hidden="true" /><input type="search" aria-label="搜索项目" maxLength={120} placeholder="搜索项目" value={search} onChange={(event) => setSearch(event.target.value)} /></label><Button onClick={() => setCreating(true)}><Plus data-icon="inline-start" aria-hidden="true" />新建项目</Button></div>
    <div className="page-filter" role="group" aria-label="制作类型">{filters.map((item) => <button type="button" key={item.value} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>{item.label}</button>)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="cover-grid cover-grid-large" aria-busy={loading}>{projects.map((project) => { const total = project.task_count - (project.states.cancelled || 0), review = project.states.awaiting_review || 0; return <a key={project.id} href={"/projects/" + project.id} className="cover-card"><ProjectThumb cover={project.cover} /><strong title={project.name}>{project.name}</strong>
      <small>{projectKindLabels[project.kind]} · {project.asset_count} 个素材{total ? " · 已交付 " + (project.states.approved || 0) + "/" + total : ""}</small>{!!review && <span className="cover-badge">{review} 待审核</span>}</a>; })}</div>
    {loading && !projects.length && <p className="page-empty" role="status">正在载入项目…</p>}
    {!loading && !error && !projects.length && (search || filter ? <p className="page-empty">没有匹配的项目。</p> : <div className="page-empty"><FolderPlus aria-hidden="true" /><strong>还没有项目</strong><p>一个项目装下一部作品的画板、素材和成片。</p><Button onClick={() => setCreating(true)}>新建项目</Button></div>)}
    {cursor && <Button variant="outline" className="page-more" disabled={loading} onClick={more}>加载更多</Button>}
    <ProjectDialog open={creating} onOpenChange={setCreating} onSaved={(project) => window.location.assign("/projects/" + project.id)} />
  </main>;
}
