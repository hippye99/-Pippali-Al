"use client";
import { LimitText } from "./upgrade";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Project, ProjectKind } from "../../lib/project-types";
import { AppSelect } from "./form-controls";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

// 新建和编辑共用一个弹窗：传入 project 就是编辑
export function ProjectDialog({ open, onOpenChange, project, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; project?: Project; onSaved: (project: Project) => void }) {
  const [name, setName] = useState(""), [description, setDescription] = useState(""), [kind, setKind] = useState<ProjectKind>("video");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { if (open) { setName(project?.name || ""); setDescription(project?.description || ""); setKind(project?.kind || "video"); setError(""); } }, [open]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/projects" + (project ? "/" + project.id : ""), { method: project ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, description, kind }) });
      const value = await response.json(); if (!response.ok) throw new Error(value.error || "项目保存失败"); onSaved(value); onOpenChange(false);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}><DialogContent className="studio-dialog">
    <DialogHeader><DialogTitle>{project ? "编辑项目" : "新建项目"}</DialogTitle><DialogDescription className="sr-only">填写项目名称、制作类型和说明。</DialogDescription></DialogHeader>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>项目名称<input required autoFocus maxLength={80} placeholder="例如，Ollie 第 1 集" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label>制作类型<AppSelect aria-label="制作类型" value={kind} onChange={(event) => setKind(event.target.value as ProjectKind)}><option value="video">视频成片</option><option value="game_frames">游戏动作帧</option><option value="mixed">综合制作</option></AppSelect></label>
      <label>项目说明（选填）<textarea maxLength={2000} rows={3} placeholder="制作目标、交付要求" value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      {error && <p className="error" role="alert"><LimitText text={error} /></p>}
      <div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit" disabled={busy || !name.trim()}>{busy ? "正在保存…" : project ? "保存" : "创建并进入"}</Button></div>
    </fieldset></form>
  </DialogContent></Dialog>;
}
