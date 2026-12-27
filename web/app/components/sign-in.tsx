"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Entrance } from "./entrance";
import { GoogleMark, goToGoogle, googleReturnPath } from "./google-login";
import { send, useStudio } from "./studio-context";
import { Button } from "./ui/button";

// 没登录时代替整个页面显示，网址不变，登录后刷新就回到原来要去的地方
export function SignInGate({ children }: { children: ReactNode }) {
  const path = usePathname(), { profile } = useStudio();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [byPassword, setByPassword] = useState(false), [phone, setPhone] = useState("");
  if (path === "/join" || path === googleReturnPath || path === "/welcome" || path === "/games" || path.startsWith("/games/") && path !== "/games/manage") return children;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try { await send("/api/session", "POST", { login: form.get("login"), password: form.get("password") }); window.location.reload(); }
    catch (failure) { setError((failure as Error).message); setBusy(false); }
  }
  // 短信还没接：先把界面放好，点了如实说明，不假装发出验证码
  function sms(event?: FormEvent<HTMLFormElement>) { event?.preventDefault(); setError(/^1[3-9]\d{9}$/.test(phone) ? "短信登录还没接通，请先用" + (profile.googleClientId ? " Google 或" : "") + "密码登录" : "请填写 11 位手机号"); }
  async function google() { setBusy(true); setError(""); try { await goToGoogle("login"); } catch (failure) { setError((failure as Error).message); setBusy(false); } }
  return <Entrance title={"登录" + profile.name}>
    {profile.googleClientId && <div className="google-entry"><Button type="button" variant="outline" disabled={busy} onClick={() => void google()}><GoogleMark />用 Google 登录</Button><span>{byPassword ? "或用密码" : "或用手机号"}</span></div>}
    {!byPassword ? <form key="phone" className="plain-form" onSubmit={sms} noValidate><fieldset disabled={busy}>
      <label>手机号<span className="phone-field"><span aria-hidden="true">+86</span><input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" autoFocus={!profile.googleClientId} value={phone} onChange={(event) => { setPhone(event.target.value.replace(/\D/g, "").replace(/^86(?=1)/, "").slice(0, 11)); setError(""); }} /></span></label>
      <div className="code-field"><label htmlFor="sms-code">验证码</label><div><input id="sms-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /><Button type="button" variant="outline" onClick={() => sms()}>获取验证码</Button></div></div>
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit">登录</Button>
    </fieldset></form> : <form key="password" className="plain-form" onSubmit={submit}><fieldset disabled={busy}>
      <label>登录名<input name="login" required autoFocus autoComplete="username" autoCapitalize="none" maxLength={64} /></label>
      <label>密码<input name="password" type="password" required autoComplete="current-password" maxLength={200} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "正在登录…" : "登录"}</Button>
      <small>忘记密码时，请负责人给你生成新的登录链接。</small>
    </fieldset></form>}
    <button type="button" className="text-button entrance-switch" disabled={busy} onClick={() => { setError(""); setByPassword(!byPassword); }}>{byPassword ? "用手机号登录" : "用密码登录"}</button>
  </Entrance>;
}

export function JoinPage() {
  const [token, setToken] = useState(""), [person, setPerson] = useState<{ name: string; login: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    const value = window.location.hash.slice(1); setToken(value);
    send("/api/join", "POST", { token: value }).then(setPerson).catch((failure: Error) => setError(failure.message));
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("again")) { setError("两次输入的密码不一样"); return; }
    setBusy(true); setError("");
    try { await send("/api/join", "POST", { token, password: form.get("password") }); window.location.replace("/"); }
    catch (failure) { setError((failure as Error).message); setBusy(false); }
  }
  if (!person) return <Entrance title={error ? "链接打不开" : "正在检查链接…"} hint={error || undefined}>{error && <Button asChild variant="outline"><a href="/">去登录</a></Button>}</Entrance>;
  return <Entrance title={"你好，" + person.name} hint={"设置密码后进入。以后用登录名 " + person.login + " 登录。"}>
    <form className="plain-form" onSubmit={submit}><fieldset disabled={busy}>
      <input type="hidden" name="username" autoComplete="username" value={person.login} readOnly />
      <PasswordFields />
      {error && <p className="error" role="alert">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "正在进入…" : "设置密码并进入"}</Button>
    </fieldset></form>
  </Entrance>;
}

export function PasswordFields({ label = "密码" }: { label?: string }) {
  return <><label>{label}<input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" placeholder="至少 8 位" /></label>
    <label>再输一次<input name="again" type="password" required minLength={8} maxLength={200} autoComplete="new-password" /></label></>;
}
