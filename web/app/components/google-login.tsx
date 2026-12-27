"use client";
import { useEffect, useRef, useState } from "react";
import { Entrance } from "./entrance";
import { send } from "./studio-context";
import { Button } from "./ui/button";

export const googleReturnPath = "/login/google";
const backKey = "pippali-google-back";

export async function goToGoogle(mode: "login" | "link", back = window.location.pathname + window.location.search) {
  const { client_id, state, nonce } = await send("/api/session/google", "POST", { mode });
  sessionStorage.setItem(backKey, back);
  window.location.assign("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id, state, nonce, response_type: "id_token", scope: "openid email", prompt: "select_account", redirect_uri: window.location.origin + googleReturnPath }));
}

export function GoogleMark() {
  return <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>;
}

// Google 把身份信息放在网址的 # 后面带回来，这部分不会出现在服务器日志里；读完马上从地址栏清掉
export function GoogleReturn() {
  const [error, setError] = useState(""), started = useRef(false);
  useEffect(() => {
    if (started.current) return; started.current = true;
    const values = new URLSearchParams(window.location.hash.slice(1)), saved = sessionStorage.getItem(backKey) || "/", back = /^\/(?!\/)/.test(saved) && !saved.startsWith(googleReturnPath) ? saved : "/";
    window.history.replaceState(null, "", googleReturnPath); sessionStorage.removeItem(backKey);
    if (values.get("error")) { setError(values.get("error") === "access_denied" ? "你取消了 Google 登录。" : "Google 没有完成登录（" + values.get("error") + "）。"); return; }
    if (!values.get("id_token")) { window.location.replace("/"); return; }
    send("/api/session/google", "PUT", { state: values.get("state"), token: values.get("id_token") }).then((result) => window.location.replace(result.mode === "guest" ? "/welcome" : back)).catch((failure: Error) => setError(failure.message));
  }, []);
  return <Entrance title={error ? "没有登录成功" : "正在用 Google 登录…"} hint={error || undefined}>{error && <Button asChild variant="outline"><a href="/">返回</a></Button>}</Entrance>;
}
