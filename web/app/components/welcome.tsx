"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { GuestStatus } from "../../lib/account-types";
import { Entrance } from "./entrance";
import { goToGoogle } from "./google-login";
import { PlanList } from "./plan-list";
import { send, StudioLogo } from "./studio-context";
import { Button } from "./ui/button";

// 还没有工作室的人：加入和开通放在同一屏，不再分步骤
export function Welcome() {
  const [guest, setGuest] = useState<GuestStatus | null>(null), [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [failed, setFailed] = useState<"join" | "plan">("join");
  useEffect(() => { send("/api/guest", "GET").then(setGuest).catch(() => window.location.replace("/")); }, []);
  async function run(work: () => Promise<void>) { setBusy(true); setError(""); try { await work(); } catch (failure) { setError((failure as Error).message); } setBusy(false); }
  function go(body: Record<string, unknown>) { void run(async () => { await send("/api/guest", "POST", body); window.location.assign("/"); }); }
  function join(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); setFailed("join"); go({ action: "join", code: form.get("code") }); }
  function link(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); setFailed("join"); void run(async () => { await send("/api/session", "POST", { login: form.get("login"), password: form.get("password") }); await send("/api/guest", "PUT"); window.location.assign("/"); }); }
  if (!guest) return <Entrance title="正在读取…" />;
  const problem = error && <p className="error" role="alert">{error}</p>;
  return <div className="studio-shell welcome">
    <header><StudioLogo className="welcome-logo" /><span>{guest.email}{guest.signed_in ? <a className="text-button" href="/">返回工作台</a> : <button type="button" className="text-button" disabled={busy} onClick={() => void run(() => goToGoogle("login", "/"))}>换个账号</button>}</span></header>
    <main>
      <h1>加入工作室，或者开通自己的</h1>
      <div className="welcome-grid">
        <section className="welcome-join" aria-labelledby="join-title">
          {linking ? <><h2 id="join-title">绑定已有账户</h2><p>输一次密码，以后用这个 Google 账号就能直接登录。</p>
            <form key="link" className="plain-form" onSubmit={link}><fieldset disabled={busy}>
              <label>登录名<input name="login" required autoFocus maxLength={64} autoComplete="username" autoCapitalize="none" /></label>
              <label>密码<input name="password" type="password" required maxLength={200} autoComplete="current-password" /></label>
              {failed === "join" && problem}<Button type="submit" disabled={busy}>登录并绑定</Button></fieldset></form></>
          : <><h2 id="join-title">加入工作室</h2><p>向工作室的负责人要一个邀请码，填好就能进去。</p>
            <form key="join" className="plain-form" onSubmit={join}><fieldset disabled={busy}>
              <label>邀请码<input name="code" className="welcome-code" required maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-EFGH" /></label>
              {failed === "join" && problem}<Button type="submit" disabled={busy}>申请加入</Button></fieldset></form></>}
          {!guest.signed_in && <button type="button" className="text-button" disabled={busy} onClick={() => { setError(""); setLinking(!linking); }}>{linking ? "返回" : "已经有密码账户？绑定它"}</button>}
        </section>
        <div className="welcome-or" aria-hidden="true"><span>或</span></div>
        <PlanList title="开通自己的工作室" textModel={guest.text_model} action={(plan) => !plan.open ? <Button disabled>还没开放</Button> : <><Button disabled={busy} onClick={() => { setFailed("plan"); go(guest.free_studio ? { action: "enter", studio: guest.free_studio } : { action: "create" }); }}>{guest.free_studio ? "进入我的工作室" : "创建工作室"}</Button>{failed === "plan" && problem}</>} />
      </div>
    </main>
  </div>;
}
