"use client";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { AppFileInput } from "./form-controls";
import { fileSize } from "./asset-picker";
import { ProjectSelector } from "./project-context";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

export const tagsFrom = (text: string) => text.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean);

export function AssetUpload({ open, onOpenChange, files, onFiles, projectId, categories, onDone, onImportHistory }: {
  open: boolean; onOpenChange: (open: boolean) => void; files: File[]; onFiles: (files: File[]) => void;
  projectId: string; categories: string[]; onDone: (message: string) => void; onImportHistory: () => void;
}) {
  const [category, setCategory] = useState("未分类"), [tags, setTags] = useState(""), [project, setProject] = useState(projectId);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { if (open) { setProject(projectId); setError(""); } }, [open, projectId]);
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  const problem = files.length > 24 ? "每批最多 24 个文件。" : bytes > 128 * 1024 * 1024 ? "每批总计不能超过 128 MB。" : "";
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const body = new FormData(); files.forEach((file) => body.append("files", file));
      body.append("category", category); body.append("tags", JSON.stringify(tagsFrom(tags))); body.append("project_id", project);
      const response = await fetch("/api/assets", { method: "POST", body }); const result = await response.json();
      if (!response.ok) throw new Error(result.error || "上传失败，请重试");
      onFiles([]); onOpenChange(false); onDone("已收录 " + result.count + " 个文件，相同内容自动复用已有素材。");
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) { onOpenChange(next); if (!next) onFiles([]); } }}>
    <DialogContent className="studio-dialog">
      <DialogHeader><DialogTitle>上传素材</DialogTitle><DialogDescription>视频、图片、音频，或 MD / TXT / JSON 文档。每个最多 32 MB，文档最多 1 MB。</DialogDescription></DialogHeader>
      <form onSubmit={submit}><fieldset disabled={busy}>
        <AppFileInput aria-label="选择素材文件" multiple accept=".mp4,.png,.jpg,.jpeg,.wav,.mp3,.m4a,.md,.txt,.json" buttonLabel={files.length ? "继续添加" : "选择文件"} emptyLabel={files.length ? "已选 " + files.length + " 个，共 " + fileSize(bytes) : "也可以把文件直接拖到素材页"}
          onChange={(event) => { const picked = Array.from(event.target.files || []); event.target.value = ""; onFiles([...files, ...picked]); }} />
        {files.length > 0 && <ul className="upload-files">{files.map((file, index) => <li key={index}><span>{file.name}</span><small>{fileSize(file.size)}</small><button type="button" aria-label={"移除 " + file.name} onClick={() => onFiles(files.filter((_, i) => i !== index))}><X aria-hidden="true" /></button></li>)}</ul>}
        <ProjectSelector label="所属项目" value={project} onChange={setProject} />
        <div className="dialog-row"><label>分类<input maxLength={40} list="asset-categories" value={category} onChange={(event) => setCategory(event.target.value)} /></label>
          <label>标签<input placeholder="用逗号分隔" value={tags} onChange={(event) => setTags(event.target.value)} /></label></div>
        <datalist id="asset-categories">{categories.map((value) => <option key={value} value={value} />)}</datalist>
        {(error || problem) && <p className="error" role="alert">{error || problem}</p>}
        <div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => { onOpenChange(false); onFiles([]); onImportHistory(); }}>收录历史任务素材</Button><Button type="submit" disabled={busy || !files.length || !!problem}>{busy ? "正在上传…" : "上传"}</Button></div>
      </fieldset></form>
    </DialogContent>
  </Dialog>;
}
