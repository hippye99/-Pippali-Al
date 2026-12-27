"use client";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { ideaStatuses, parts, stageName, type Game, type Idea, type IdeaStatus, type ManageData, type Notice } from "../../lib/community-types";
import { ConfirmButton, CopyCode, day, GamesFrame } from "./community";
import { GameDialog, manage, type Managed } from "./community-dialogs";
import { AppCheckbox, AppSelect } from "./form-controls";
import { Button } from "./ui/button";

type Tab = "ideas" | "notices" | "games" | "codes";
export function CommunityManage({ initial }: { initial: ManageData }) {
  const [data, setData] = useState(initial), [tab, setTab] = useState<Tab>("ideas"), [error, setError] = useState("");
  const [editor, setEditor] = useState<{ game?: Game; idea?: Idea } | null>(null);
  async function act(action: string, body: object) { setError(""); try { setData((await manage(action, body)).data); return true; } catch (failure) { setError((failure as Error).message); return false; } }
  const fresh = data.ideas.filter((idea) => idea.status === "new").length, tabs: [Tab, string][] = [["ideas", "投稿" + (fresh ? " " + fresh : "")], ["notices", "公告"], ["games", "项目"], ["codes", "邀请码"]];
  return <GamesFrame admin><header className="game-head"><div><h1>共创管理</h1></div>{tab === "games" && <div><Button onClick={() => setEditor({})}><Plus data-icon="inline-start" aria-hidden="true" />新建项目</Button></div>}</header>
    <div className="page-filter" role="group" aria-label="管理内容">{tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); setError(""); }}>{label}</button>)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {tab === "ideas" && (data.ideas.length ? <div className="manage-ideas">{data.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} games={data.games} act={act} start={() => setEditor({ idea })} />)}</div> : <p className="games-empty">还没有投稿。先到「邀请码」生成一个，发到群里。</p>)}
    {tab === "notices" && <NoticeManage notices={data.notices} act={act} />}
    {tab === "games" && (data.games.length ? <ul className="games-panel manage-rows">{data.games.map((game) => <li key={game.id}><div><strong>{game.title}{!game.visible && <span className="games-tag">未公开</span>}</strong><small>{stageName(game.stage)} · {game.updates.length} 条进展</small></div>
      <div><Button asChild size="sm" variant="outline"><a href={"/games/" + game.id}>更新进度</a></Button><Button size="sm" variant="ghost" onClick={() => setEditor({ game })}>编辑</Button><ConfirmButton label="删除" onConfirm={() => void act("delete_game", { id: game.id })} /></div></li>)}</ul> : <p className="games-empty">还没有项目。</p>)}
    {tab === "codes" && <Codes data={data} act={act} />}
    <GameDialog key={editor?.game?.id || editor?.idea?.id || "new"} open={!!editor} onOpenChange={(open) => { if (!open) setEditor(null); }} game={editor?.game} idea={editor?.idea} onSaved={(result: Managed) => setData(result.data)} />
  </GamesFrame>;
}

type Act = (action: string, body: object) => Promise<boolean>;
function IdeaCard({ idea, games, act, start }: { idea: Idea; games: Game[]; act: Act; start: () => void }) {
  const [reply, setReply] = useState(idea.reply), [edited, setStatus] = useState<IdeaStatus | null>(null), [linked, setLinked] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const status = edited ?? idea.status, project = linked ?? idea.project_id ?? "", changed = reply !== idea.reply || status !== idea.status || project !== (idea.project_id ?? "");
  async function save(event: FormEvent) { event.preventDefault(); setBusy(true); if (await act("answer_idea", { id: idea.id, reply, status, project_id: project })) { setStatus(null); setLinked(null); setReply(reply.trim()); } setBusy(false); }
  return <article className="games-panel manage-idea"><header><div><h2>{idea.title}</h2><small>{idea.name} · {day(idea.created_at)} · {parts[idea.part]}</small></div><span className="games-tag" data-status={idea.status}>{ideaStatuses[idea.status]}</span></header>
    <p>{idea.body}</p>
    <dl>{idea.reference && <div><dt>参考游戏</dt><dd>{idea.reference}</dd></div>}{idea.contact && <div><dt>联系方式</dt><dd>{idea.contact}</dd></div>}{idea.code && <div><dt>邀请码</dt><dd>{idea.code}</dd></div>}</dl>
    <form className="plain-form" onSubmit={save}><fieldset disabled={busy}><label>回复（进来的人都能看到）<textarea rows={3} maxLength={2000} value={reply} onChange={(event) => setReply(event.target.value)} /></label>
      <div className="manage-fields"><label>状态<AppSelect aria-label="投稿状态" value={status} onChange={(event) => setStatus(event.target.value as IdeaStatus)}>{Object.entries(ideaStatuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</AppSelect></label>
        <label>对应项目<AppSelect aria-label="对应项目" value={project} onChange={(event) => setLinked(event.target.value)}><option value="">没有</option>{games.map((game) => <option key={game.id} value={game.id}>{game.title}</option>)}</AppSelect></label></div>
      <div className="manage-actions"><Button type="submit" disabled={!changed}>{busy ? "正在保存…" : "保存"}</Button>{!idea.project_id && <Button type="button" variant="outline" onClick={start}>变成项目</Button>}<ConfirmButton label="删除投稿" onConfirm={() => void act("delete_idea", { id: idea.id })} /></div></fieldset></form></article>;
}

// 上面的表单发新公告，点「编辑」时换成那一条的内容
function NoticeManage({ notices, act }: { notices: Notice[]; act: Act }) {
  const [editing, setEditing] = useState<Notice | null>(null);
  return <><NoticeForm key={editing?.id || "new"} notice={editing} act={act} onDone={() => setEditing(null)} />
    {notices.length ? <ul className="games-panel manage-rows">{notices.map((notice) => <li key={notice.id}><div><strong>{notice.title}{notice.pinned && <span className="games-tag" data-status="new">置顶</span>}</strong><small>{day(notice.created_at)}</small></div>
      <div><Button size="sm" variant="ghost" onClick={() => { setEditing(notice); scrollTo({ top: 0 }); }}>编辑</Button><ConfirmButton label="删除" onConfirm={() => void act("delete_notice", { id: notice.id }).then((done) => { if (done && editing?.id === notice.id) setEditing(null); })} /></div></li>)}</ul> : <p className="games-empty">还没有公告。</p>}</>;
}
function NoticeForm({ notice, act, onDone }: { notice: Notice | null; act: Act; onDone: () => void }) {
  const [title, setTitle] = useState(notice?.title || ""), [body, setBody] = useState(notice?.body || ""), [pinned, setPinned] = useState(notice?.pinned || false), [busy, setBusy] = useState(false);
  async function save(event: FormEvent) { event.preventDefault(); setBusy(true); if (await act("save_notice", { id: notice?.id, title, body, pinned })) { setTitle(""); setBody(""); setPinned(false); onDone(); } setBusy(false); }
  return <form className="games-panel plain-form manage-notice" onSubmit={save}><fieldset disabled={busy}>
    <label>{notice ? "修改公告" : "公告标题"}<input required maxLength={60} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
    <label>内容（选填，网址会变成链接）<textarea rows={4} maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} /></label>
    <label className="games-check"><AppCheckbox checked={pinned} onChange={(event) => setPinned(event.target.checked)} />置顶</label>
    <div className="manage-actions"><Button type="submit" disabled={!title.trim()}>{busy ? "正在保存…" : notice ? "保存" : "发布公告"}</Button>{notice && <Button type="button" variant="ghost" onClick={onDone}>取消</Button>}</div></fieldset></form>;
}

function Codes({ data, act }: { data: ManageData; act: Act }) {
  const [busy, setBusy] = useState(false);
  async function add(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget; setBusy(true); if (await act("add_code", Object.fromEntries(new FormData(form)))) form.reset(); setBusy(false); }
  return <><form className="games-panel plain-form manage-code" onSubmit={add}><fieldset disabled={busy}><label>备注（选填）<input name="note" maxLength={60} placeholder="发给谁，或哪个群" /></label><label>能进几人<input name="uses" type="number" min={1} max={500} defaultValue={50} required /></label><Button type="submit">生成邀请码</Button></fieldset></form>
    {data.codes.length ? <ul className="games-panel manage-rows">{data.codes.map((code) => { const open = !code.closed && code.used < code.uses; return <li key={code.code} data-off={!open}><div><CopyCode code={code.code} /><small>{[code.note, "进了 " + code.used + " / " + code.uses + " 人", code.closed ? "已停用" : ""].filter(Boolean).join(" · ")}</small></div><Button size="sm" variant="ghost" onClick={() => void act("toggle_code", { code: code.code, closed: !code.closed })}>{code.closed ? "重新启用" : "停用"}</Button></li>; })}</ul> : <p className="games-empty">还没有邀请码。</p>}</>;
}
