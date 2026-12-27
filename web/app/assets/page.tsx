"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Folder, LayoutGrid, Search, Tag, Trash2, Upload } from "lucide-react";
import type { AssetKind, AssetList } from "../../lib/asset-types";
import type { ProjectOption } from "../../lib/project-types";
import { AssetDetail } from "../components/asset-detail";
import { fileSize } from "../components/asset-picker";
import { AssetUpload } from "../components/asset-upload";
import { AssetThumb } from "../components/thumbs";
import { Button } from "../components/ui/button";

const kinds: { kind: AssetKind | ""; label: string }[] = [{ kind: "", label: "全部" }, { kind: "video", label: "视频" }, { kind: "image", label: "图片" }, { kind: "audio", label: "音频" }, { kind: "document", label: "文档" }];
// 左侧选「在哪」，工具栏选「哪种类型」，两者可以叠加
type Place = { category: string; project: string; trash: boolean };
const everything: Place = { category: "", project: "", trash: false };
async function api<T>(url: string, init?: RequestInit): Promise<T> { const response = await fetch(url, { ...init, cache: "no-store" }); const value = await response.json(); if (!response.ok) throw new Error(value.error || "素材操作失败"); return value; }

function RailItem({ active, icon, label, count, onClick }: { active: boolean; icon: ReactNode; label: string; count?: number; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick}>{icon}<span title={label}>{label}</span>{!!count && <small>{count}</small>}</button>;
}
function RailGroup({ title, children }: { title: string; children: ReactNode[] }) {
  const [all, setAll] = useState(false);
  if (!children.length) return null;
  return <div className="library-rail-group" role="group" aria-label={title}><h2>{title}</h2>{all ? children : children.slice(0, 8)}{children.length > 8 && <button type="button" className="library-rail-more" onClick={() => setAll(!all)}>{all ? "收起" : "展开全部 " + children.length}</button>}</div>;
}

export default function AssetsPage() {
  const [place, setPlace] = useState<Place | null>(null), [kind, setKind] = useState<AssetKind | "">(""), [search, setSearch] = useState(""), [selected, setSelected] = useState("");
  const [data, setData] = useState<AssetList | null>(null), [projects, setProjects] = useState<ProjectOption[]>([]), [reload, setReload] = useState(0);
  const [listing, setListing] = useState(true), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false), [files, setFiles] = useState<File[]>([]), [dragging, setDragging] = useState(false), [importing, setImporting] = useState(false);
  const listRequest = useRef<AbortController | null>(null), dragDepth = useRef(0);
  const current = place || everything;

  useEffect(() => {
    const query = new URLSearchParams(window.location.search); setPlace({ ...everything, project: query.get("project") || "" }); setSelected(query.get("asset") || "");
    api<{ projects: ProjectOption[] }>("/api/projects?choices=1").then((value) => setProjects(value.projects)).catch(() => {});
  }, []);
  // 选中的素材和项目写进地址栏，刷新或分享链接后还在原位
  useEffect(() => {
    if (!place) return; const query = new URLSearchParams(); if (place.project) query.set("project", place.project); if (selected) query.set("asset", selected);
    window.history.replaceState(window.history.state, "", "/assets" + (query.size ? "?" + query : ""));
  }, [place, selected]);
  const listUrl = "/api/assets?" + new URLSearchParams({ q: search, kind, category: current.category, trash: current.trash ? "1" : "0", project: current.project });
  const ready = !!place;
  useEffect(() => {
    if (!ready) return; const controller = new AbortController(); listRequest.current = controller; setListing(true); setError("");
    const timer = setTimeout(() => {
      api<AssetList>(listUrl, { signal: controller.signal }).then((next) => { if (!controller.signal.aborted) setData(next); })
        .catch((failure: Error) => { if (!controller.signal.aborted) { setData(null); setError(failure.message); } }).finally(() => { if (!controller.signal.aborted) setListing(false); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ready, listUrl, reload]);
  useEffect(() => { if (!message || importing) return; const timer = setTimeout(() => setMessage(""), 8000); return () => clearTimeout(timer); }, [message, importing]);

  function choose(next: Partial<Place>) { setPlace({ ...everything, ...next }); setSelected(""); }
  async function more() {
    const signal = listRequest.current?.signal; if (!data?.next_cursor) return; setListing(true);
    try { const next = await api<AssetList>(listUrl + "&before=" + data.next_cursor, { signal }); if (!signal?.aborted) setData((old) => old ? { ...next, assets: [...old.assets, ...next.assets] } : next); }
    catch (failure) { if (!signal?.aborted) setError((failure as Error).message); } finally { if (!signal?.aborted) setListing(false); }
  }
  async function importHistory() {
    setImporting(true); setError("");
    try {
      let after: string | null = null, imported = 0; const skipped: { name: string; reason: string }[] = [];
      do {
        const value: { imported: number; skipped: { name: string; reason: string }[]; next_cursor: string | null } = await api("/api/assets/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ after }) });
        imported += value.imported; skipped.push(...value.skipped); after = value.next_cursor; setMessage("正在收录历史素材，已处理 " + imported + " 个文件…");
      } while (after);
      setMessage("历史素材收录完成，处理 " + imported + " 个文件，相同内容自动去重。" + (skipped.length ? "跳过 " + skipped.length + " 个任务：" + skipped.slice(0, 3).map((item) => item.name + "（" + item.reason + "）").join("；") : "")); setReload((value) => value + 1);
    } catch (failure) { setMessage(""); setError((failure as Error).message); } finally { setImporting(false); }
  }
  const closeDetail = useCallback(() => setSelected(""), []);
  const hasFiles = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");
  const { trash: trashed = 0, ...live } = data?.counts || {}, total = Object.values(live).reduce((sum, count) => sum + count, 0);
  const title = current.trash ? "回收站" : current.project ? projects.find((item) => item.id === current.project)?.name || "项目素材" : current.category || "全部素材";
  const filtered = !!search || !!kind || !!current.category || !!current.project;
  return <main className="library" data-detail={!!selected} onDragEnter={(event) => { if (hasFiles(event)) { event.preventDefault(); dragDepth.current++; setDragging(true); } }} onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }} onDragLeave={(event) => { if (hasFiles(event) && --dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false); } }}
    onDrop={(event) => { if (!hasFiles(event)) return; event.preventDefault(); dragDepth.current = 0; setDragging(false); setFiles(Array.from(event.dataTransfer.files)); setUploadOpen(true); }}>
    <nav className="library-rail" aria-label="素材分类">
      <div className="library-rail-group"><RailItem active={!current.trash && !current.category && !current.project} icon={<LayoutGrid aria-hidden="true" />} label="全部素材" count={total} onClick={() => choose({})} /></div>
      <RailGroup title="项目">{projects.map((project) => <RailItem key={project.id} active={current.project === project.id} icon={<Folder aria-hidden="true" />} label={project.name} onClick={() => choose({ project: project.id })} />)}</RailGroup>
      <RailGroup title="分类">{(data?.categories || []).map((category) => <RailItem key={category} active={current.category === category} icon={<Tag aria-hidden="true" />} label={category} onClick={() => choose({ category })} />)}</RailGroup>
      <div className="library-rail-group"><RailItem active={current.trash} icon={<Trash2 aria-hidden="true" />} label="回收站" count={trashed} onClick={() => choose({ trash: true })} /></div>
    </nav>
    <section className="library-main" aria-label="素材列表">
      <div className="page-bar"><h1>{title}</h1><label className="page-search"><Search aria-hidden="true" /><input type="search" aria-label="搜索素材" maxLength={120} placeholder="搜索文件名、分类或标签" value={search} onChange={(event) => setSearch(event.target.value)} /></label><Button onClick={() => setUploadOpen(true)}><Upload data-icon="inline-start" aria-hidden="true" />上传</Button></div>
      <div className="page-filter" role="group" aria-label="素材类型">{kinds.map((item) => <button type="button" key={item.kind} aria-pressed={kind === item.kind} onClick={() => setKind(item.kind)}>{item.label}</button>)}</div>
      {message && <p role="status" className="page-notice">{message}</p>}{error && <p className="error" role="alert">{error}</p>}
      <div className="library-grid" aria-busy={listing}>{data?.assets.map((asset) => <button type="button" key={asset.id} className="library-item" aria-pressed={selected === asset.id} onClick={() => setSelected(selected === asset.id ? "" : asset.id)}><AssetThumb asset={asset} /><strong title={asset.name}>{asset.name}</strong><small>{fileSize(asset.bytes)}{asset.tags.length ? " · " + asset.tags.join("、") : ""}</small></button>)}</div>
      {!data && listing && <p className="page-empty" role="status">正在载入素材…</p>}
      {data && !data.total && !listing && (current.trash ? <p className="page-empty">回收站是空的。</p> : filtered ? <p className="page-empty">没有匹配的素材。</p> : <div className="page-empty"><Upload aria-hidden="true" /><strong>还没有素材</strong><p>把文件拖到这里，或点右上角上传。</p></div>)}
      {data?.next_cursor && <Button variant="outline" className="page-more" onClick={more} disabled={listing}>加载更多</Button>}
    </section>
    {selected && <AssetDetail key={selected} id={selected} onClose={closeDetail} onChanged={(text, removed) => { setMessage(text); if (removed) setSelected(""); setReload((value) => value + 1); }} />}
    {dragging && <div className="library-drop" aria-hidden="true"><Upload /><strong>松开鼠标，上传到素材库</strong></div>}
    <AssetUpload open={uploadOpen} onOpenChange={setUploadOpen} files={files} onFiles={setFiles} projectId={current.project} categories={data?.categories || []} onDone={(text) => { setMessage(text); setReload((value) => value + 1); }} onImportHistory={() => void importHistory()} />
  </main>;
}
