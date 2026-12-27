"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { parts, stages, type Game, type Idea, type ManageData, type Part, type StageId } from "../../lib/community-types";
import { AppCheckbox, AppSelect } from "./form-controls";
import { send } from "./studio-context";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

export type Managed = { id?: string; data: ManageData };
export const manage = (action: string, body: object) => send("/api/community/manage", "POST", { action, ...body }) as Promise<Managed>;

function StageSelect({ value, onChange }: { value: StageId; onChange: (stage: StageId) => void }) {
  return <AppSelect aria-label="阶段" value={value} onChange={(event) => onChange(event.target.value as StageId)}>{stages.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</AppSelect>;
}

// 新建、编辑、从投稿立项共用；从投稿立项时只带标题，投稿原文不会自动公开
export function GameDialog({ open, onOpenChange, game, idea, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; game?: Game; idea?: Idea; onSaved: (result: Managed) => void }) {
  const [stage, setStage] = useState<StageId>("plan"), [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { if (open) { setStage(game?.stage || "plan"); setVisible(game?.visible || false); setError(""); } }, [open]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = Object.fromEntries(new FormData(event.currentTarget)); setBusy(true); setError("");
    try { const result = await manage("save_game", { ...form, id: game?.id, idea_id: idea?.id, stage, visible }); onOpenChange(false); onSaved(result); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}><DialogContent className="studio-dialog">
    <DialogHeader><DialogTitle>{game ? "编辑项目" : idea ? "把投稿变成项目" : "新建项目"}</DialogTitle><DialogDescription className="sr-only">填写公开页上显示的项目内容。</DialogDescription></DialogHeader>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>项目名称<input name="title" required maxLength={60} defaultValue={game?.title || idea?.title} /></label>
      <label>一句话介绍<input name="summary" required maxLength={120} defaultValue={game?.summary} /></label>
      <label>详细介绍（选填）<textarea name="body" maxLength={4000} rows={4} defaultValue={game?.body} /></label>
      <label>阶段<StageSelect value={stage} onChange={setStage} /></label>
      <label>想法来自（选填，会公开）<input name="credit" maxLength={60} defaultValue={game?.credit} placeholder="先问过对方再写" /></label>
      <label>试玩链接（选填）<input name="link" type="url" maxLength={500} defaultValue={game?.link} placeholder="https://" /></label>
      <label className="games-check"><AppCheckbox checked={visible} onChange={(event) => setVisible(event.target.checked)} />所有人可见</label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit">{busy ? "正在保存…" : "保存"}</Button></div>
    </fieldset></form></DialogContent></Dialog>;
}

export function UpdateForm({ game, onSaved }: { game: Game; onSaved: () => void }) {
  const [stage, setStage] = useState<StageId>(game.stage), [words, setWords] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await manage("add_update", { id: game.id, body: words, stage }); setWords(""); onSaved(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <form className="games-panel plain-form game-write" onSubmit={submit}><fieldset disabled={busy}>
    <label>发一条进展<textarea required maxLength={2000} rows={3} value={words} onChange={(event) => setWords(event.target.value)} placeholder="这次做了什么，下一步做什么" /></label>
    <div><label>现在到哪一步<StageSelect value={stage} onChange={setStage} /></label><Button type="submit" disabled={!words.trim()}>{busy ? "正在发布…" : "发布进展"}</Button></div>
    {error && <p className="error" role="alert">{error}</p>}</fieldset></form>;
}

export function IdeaDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [part, setPart] = useState<Part>("idea"), [busy, setBusy] = useState(false), [error, setError] = useState(""), key = useRef("");
  // 每次打开换一个编号；同一次里重试编号不变，不会重复投
  useEffect(() => { if (open) { key.current = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join(""); setPart("idea"); setError(""); } }, [open]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = Object.fromEntries(new FormData(event.currentTarget)); setBusy(true); setError("");
    try { await send("/api/community/ideas", "POST", { ...form, part, request_key: key.current }); onOpenChange(false); onSaved(); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}><DialogContent className="studio-dialog idea-dialog" onInteractOutside={(event) => event.preventDefault()}>
    <DialogHeader><DialogTitle>投稿想法</DialogTitle><DialogDescription>除了联系方式，进来的人都能看到。</DialogDescription></DialogHeader>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>怎么称呼你<input name="name" required maxLength={40} autoComplete="nickname" /></label>
      <label>给想法起个名字<input name="title" required maxLength={60} /></label>
      <label>想法<textarea name="body" required maxLength={3000} rows={6} placeholder="玩家要做什么？哪一下最好玩？" /></label>
      <label>参考游戏（选填）<input name="reference" maxLength={300} placeholder="像哪款游戏的哪个部分" /></label>
      <div className="games-choice"><span id="part-label">你想怎么参与</span><div className="page-filter" role="group" aria-labelledby="part-label">{(Object.keys(parts) as Part[]).map((id) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>{parts[id]}</button>)}</div></div>
      <label>联系方式（选填，只有我们看得到）<input name="contact" maxLength={100} placeholder="抖音号或微信" /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button type="submit">{busy ? "正在提交…" : "提交想法"}</Button></div>
    </fieldset></form></DialogContent></Dialog>;
}
