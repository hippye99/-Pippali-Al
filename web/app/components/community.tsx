"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Check, Copy, Moon, Pause, Pencil, Play, Plus, Settings2, Sun } from "lucide-react";
import { ideaStatuses, parts, stageName, stages, type Game, type GameDetail, type Notice, type PublicIdea, type StageId } from "../../lib/community-types";
import { applyTheme, watchSystemTheme } from "../../lib/theme";
import { GameDialog, IdeaDialog, UpdateForm } from "./community-dialogs";
import { send } from "./studio-context";
import { Button } from "./ui/button";

// 固定用北京时间，服务器和浏览器显示一致
export const day = (time: number) => new Date(time).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric" });

// 封面用工作室定稿的循环动画（去掉声音），标题切成几条，骑士每次砸剑时跟着错位闪一下。
// 顶栏主题按钮旁边可以暂停，暂停过的设备下次打开也不自动播；系统设了减少动态效果时也不自动播
const strikes = [1.67, 4.17, 6.67, 9.17], bands = [[0, 24], [23.5, 41], [40.5, 58], [57.5, 77], [76.5, 100]], pausedKey = "pippali-games-cover-paused";
// 安卓上微信、QQ 这类浏览器要靠这几个属性才肯在页面里播，不抢去全屏
const inline = { "webkit-playsinline": "true", "x5-playsinline": "true", "x5-video-player-type": "h5-page" };
function Hero() {
  const video = useRef<HTMLVideoElement>(null), title = useRef<HTMLHeadingElement>(null), [playing, setPlaying] = useState(false), [slot, setSlot] = useState<Element | null>(null);
  useEffect(() => setSlot(document.querySelector("[data-cover-slot]")), []);
  useEffect(() => {
    const clip = video.current, heading = title.current; if (!clip || !heading) return;
    let last = 0, frame = 0, paused = false;
    function glitch() {
      heading!.querySelectorAll<HTMLElement>("[data-band]").forEach((band, index) => {
        const way = index % 2 ? 1 : -1, far = [2.5, 6, 3.5, 7, 2][index];
        band.animate([0, way * far, -way * far * .5, way * far * .25, 0].map((x) => ({ transform: "translateX(" + x + "%)" })), { duration: 380, easing: "steps(5, end)" });
      });
      heading!.querySelectorAll<HTMLElement>("[data-ghost]").forEach((ghost, index) => {
        const way = index ? 1 : -1;
        ghost.animate([{ opacity: 1, transform: `translate(${way * 2.2}%, ${way * 5}%)` }, { opacity: 1, transform: `translate(${way * -1.2}%, 0)` }, { opacity: .8, transform: `translate(${way * .8}%, ${way * -3}%)` }, { opacity: 0, transform: "none" }], { duration: 460, easing: "steps(6, end)" });
      });
    }
    function watch() {
      const now = clip!.currentTime; if (strikes.some((time) => last < time && now >= time && now - last < 1)) glitch();
      last = now; frame = requestAnimationFrame(watch);
    }
    function sync() { cancelAnimationFrame(frame); setPlaying(!clip!.paused); if (!clip!.paused) frame = requestAnimationFrame(watch); }
    clip.addEventListener("play", sync); clip.addEventListener("pause", sync);
    try { paused = localStorage.getItem(pausedKey) === "1"; } catch { /* 存不了就当没暂停过 */ }
    if (!paused && !matchMedia("(prefers-reduced-motion: reduce)").matches) void clip.play().catch(() => {});
    return () => { cancelAnimationFrame(frame); clip.removeEventListener("play", sync); clip.removeEventListener("pause", sync); };
  }, []);
  function toggle() {
    const clip = video.current; if (!clip) return; const pause = !clip.paused;
    if (pause) clip.pause(); else void clip.play().catch(() => {});
    try { localStorage.setItem(pausedKey, pause ? "1" : "0"); } catch { /* 存不了只影响下次打开 */ }
  }
  return <><video ref={video} className="games-cover" src="/brand/pippali-games-cover.mp4" poster="/brand/pippali-games-cover.jpg" muted loop playsInline disablePictureInPicture {...inline} aria-hidden="true" tabIndex={-1} />
    {slot && createPortal(<Button variant="ghost" size="icon-sm" className="cover-toggle" onClick={toggle} aria-label={playing ? "暂停封面动画" : "播放封面动画"} title={playing ? "暂停动画" : "播放动画"}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</Button>, slot)}
    <h1 ref={title} className="cyber-title"><span className="sr-only">全民制作人</span><i data-ghost="cyan" /><i data-ghost="dark" />{bands.map(([from, to]) => <i key={from} data-band style={{ clipPath: `inset(${from}% -10% ${100 - to}% -10%)` }} />)}</h1></>;
}

export function GamesFrame({ admin, cover, children }: { admin: boolean; cover?: boolean; children: ReactNode }) {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(applyTheme()); return watchSystemTheme(setDark); }, []);
  return <div className="games-frame" data-cover={cover}>
    <header className="games-head"><a href="/games" className="games-brand"><img src="/brand/pippali-games.png" alt="" width={40} height={40} /><span>Pippali Games</span></a>
      <div>{admin && <Button asChild variant="outline" size="sm"><a href="/games/manage"><Settings2 data-icon="inline-start" aria-hidden="true" />管理</a></Button>}
        <span className="games-icons">{cover && <span data-cover-slot />}<Button variant="ghost" size="icon-sm" onClick={() => setDark(applyTheme(dark ? "light" : "dark"))} aria-label={dark ? "切换浅色主题" : "切换深色主题"}>{dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}</Button></span></div></header>
    <main>{children}</main>
  </div>;
}

export function StageTrack({ stage, full }: { stage: StageId; full?: boolean }) {
  const at = stages.findIndex((item) => item.id === stage);
  if (!full) return <span className="stage-track" role="img" aria-label={"进度：" + stageName(stage) + "，第 " + (at + 1) + " 步，共 " + stages.length + " 步"}>{stages.map((item, index) => <i key={item.id} data-done={index <= at} />)}</span>;
  return <ol className="stage-steps">{stages.map((item, index) => <li key={item.id} data-state={index < at ? "done" : index === at ? "now" : "next"} aria-current={index === at ? "step" : undefined}><strong>{item.name}</strong><small>{item.hint}</small></li>)}</ol>;
}

// 没有凭邀请码进来时，/games 下的页面都只显示这个
export function CommunityGate() {
  const router = useRouter(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const code = new FormData(event.currentTarget).get("code"); setBusy(true); setError("");
    try { await send("/api/community/enter", "POST", { code }); router.refresh(); } catch (failure) { setError((failure as Error).message); setBusy(false); }
  }
  return <GamesFrame admin={false} cover><section className="games-intro games-gate"><Hero /><p><span>与 Pippali Games&nbsp;</span><span>共创全民游戏世界！</span></p>
    <form onSubmit={enter}><label htmlFor="games-code">邀请码</label><div><input id="games-code" name="code" placeholder="XXXX-XXXX" maxLength={12} required autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="games-code-hint" onChange={() => setError("")} /><Button type="submit" size="lg" disabled={busy}>{busy ? "正在进入…" : "进入"}</Button></div>
      <p id="games-code-hint" role={error ? "alert" : undefined}>{error || "没有邀请码？在社群里找我们要。"}</p></form></section></GamesFrame>;
}

export function CommunityPage({ notices, games, ideas, admin }: { notices: Notice[]; games: Game[]; ideas: PublicIdea[]; admin: boolean }) {
  const router = useRouter(), [writing, setWriting] = useState(false);
  return <GamesFrame admin={admin} cover>
    <section className="games-intro"><Hero /><p><span>与 Pippali Games&nbsp;</span><span>共创全民游戏世界！</span></p>
      <div><Button size="lg" onClick={() => setWriting(true)}>投稿想法</Button><Button asChild size="lg" variant="outline"><a href="#ideas">看大家的想法</a></Button></div></section>
    {!!notices.length && <Notices notices={notices} />}
    <section className="games-section" aria-labelledby="games-title"><h2 id="games-title">正在做的项目</h2>
      {games.length ? <ul className="games-list">{games.map((game) => <li key={game.id}><a href={"/games/" + game.id}>
        <div><h3>{game.title}{!game.visible && <span className="games-tag">未公开</span>}</h3><p>{game.summary}</p></div>
        <div className="games-stage"><span><strong>{stageName(game.stage)}</strong><small>{day(game.latest?.created_at ?? game.updated_at)}更新</small></span><StageTrack stage={game.stage} /></div>
      </a></li>)}</ul> : <p className="games-empty">第一批项目还在整理，很快就会放上来。</p>}</section>
    <section className="games-section" id="ideas" aria-labelledby="ideas-title"><header><h2 id="ideas-title">大家的想法</h2>{!!ideas.length && <Button variant="outline" size="sm" onClick={() => setWriting(true)}><Plus data-icon="inline-start" aria-hidden="true" />投稿想法</Button>}</header>
      {ideas.length ? <ul className="games-panel idea-list">{ideas.map((idea) => <IdeaItem key={idea.id} idea={idea} />)}</ul> : <p className="games-empty">还没有人投稿，来当第一个。</p>}</section>
    <IdeaDialog open={writing} onOpenChange={setWriting} onSaved={() => { router.refresh(); document.getElementById("ideas")?.scrollIntoView(); }} />
  </GamesFrame>;
}

// 首页只放最前面几条，其余点开再看；一条公告都没有时整块不出现
const noticesShown = 3;
function Notices({ notices }: { notices: Notice[] }) {
  const [all, setAll] = useState(false);
  return <section className="games-section" aria-labelledby="notices-title"><h2 id="notices-title">公告</h2>
    <ul className="games-panel idea-list">{(all ? notices : notices.slice(0, noticesShown)).map((notice) => <li key={notice.id}><header><h3>{notice.title}{notice.pinned && <span className="games-tag" data-status="new">置顶</span>}</h3><small className="notice-day">{day(notice.created_at)}</small></header>
      {notice.body && <LongText text={notice.body} links />}</li>)}</ul>
    {notices.length > noticesShown && <button type="button" className="text-button notice-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "收起" : "看全部 " + notices.length + " 条公告"}</button>}</section>;
}

/** 长文先收成四行；links 只给管理员写的内容用，把网址变成能点的链接 */
function LongText({ text, links }: { text: string; links?: boolean }) {
  const long = text.length > 160 || text.split("\n").length > 4, [open, setOpen] = useState(false);
  return <><p data-short={long && !open}>{links ? text.split(/(https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%]+)/).map((part, index) => index % 2 ? <a key={index} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part) : text}</p>
    {long && <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "收起" : "展开全文"}</button>}</>;
}

function IdeaItem({ idea }: { idea: PublicIdea }) {
  return <li><header><h3>{idea.title}</h3><span className="games-tag" data-status={idea.status}>{ideaStatuses[idea.status]}</span></header>
    <small>{[idea.name, day(idea.created_at), idea.part === "together" && parts.together].filter(Boolean).join(" · ")}</small>
    <LongText text={idea.body} />
    {idea.reference && <small className="idea-reference">参考：{idea.reference}</small>}
    {idea.reply && <blockquote><strong>我们的回复{idea.replied_at && <small>{day(idea.replied_at)}</small>}</strong><p>{idea.reply}</p></blockquote>}
    {idea.project && <a href={"/games/" + idea.project.id}>看项目进度：{idea.project.title}</a>}</li>;
}

export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return <span className="games-copy"><code>{code}</code><Button type="button" variant="outline" size="sm" onClick={() => { void navigator.clipboard.writeText(code).then(() => setCopied(true), () => {}); }}>{copied ? <Check data-icon="inline-start" aria-hidden="true" /> : <Copy data-icon="inline-start" aria-hidden="true" />}{copied ? "已复制" : "复制"}</Button></span>;
}

export function GamePage({ game, admin }: { game: GameDetail; admin: boolean }) {
  const router = useRouter(), [editing, setEditing] = useState(false), [error, setError] = useState("");
  async function remove(id: string) { setError(""); try { await send("/api/community/manage", "POST", { action: "delete_update", id }); router.refresh(); } catch (failure) { setError((failure as Error).message); } }
  return <GamesFrame admin={admin}><a className="games-back" href="/games"><ArrowLeft aria-hidden="true" />全部项目</a>
    <header className="game-head"><div><h1>{game.title}{!game.visible && <span className="games-tag">未公开</span>}</h1><p>{game.summary}</p>{game.credit && <small>想法来自 {game.credit}</small>}</div>
      <div>{game.link && <Button asChild><a href={game.link} target="_blank" rel="noopener noreferrer">试玩<ArrowUpRight data-icon="inline-end" aria-hidden="true" /></a></Button>}{admin && <Button variant="outline" onClick={() => setEditing(true)}><Pencil data-icon="inline-start" aria-hidden="true" />编辑项目</Button>}</div></header>
    <StageTrack stage={game.stage} full />
    <div className="game-columns"><section aria-labelledby="updates-title"><h2 id="updates-title">进展</h2>
      {admin && <UpdateForm key={game.updated_at} game={game} onSaved={() => router.refresh()} />}{error && <p className="error" role="alert">{error}</p>}
      {game.updates.length ? <ol className="game-updates">{game.updates.map((item) => <li key={item.id}><div><time dateTime={new Date(item.created_at).toISOString()}>{day(item.created_at)}</time><span>{stageName(item.stage)}</span>{admin && <ConfirmButton label="删除" onConfirm={() => void remove(item.id)} />}</div><p>{item.body}</p></li>)}</ol> : <p className="games-empty">还没有进展记录。</p>}</section>
      {game.body && <section aria-labelledby="about-title"><h2 id="about-title">这是个什么游戏</h2><p className="game-about">{game.body}</p></section>}</div>
    {admin && <GameDialog open={editing} onOpenChange={setEditing} game={game} onSaved={() => router.refresh()} />}
  </GamesFrame>;
}

/** 点两次才执行，用在不能撤销的删除上 */
export function ConfirmButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return <Button type="button" size="xs" variant={sure ? "destructive" : "ghost"} onBlur={() => setSure(false)} onClick={() => { if (sure) onConfirm(); setSure(!sure); }}>{sure ? "确定" + label + "？" : label}</Button>;
}
