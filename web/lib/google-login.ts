import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { cookies } from "next/headers";
import { currentViewer, enterAs, studioCookie, isSecure, linkGoogle, matchGoogle, memberForGoogle, type GoogleIdentity } from "./accounts";
import { findPlace, rememberGuest, rememberPlace } from "./studios";
import { mainStudio, within } from "./studio-scope";
import { RequestError } from "./runs";
import { googleClientId } from "./studio-settings";

// 用 OpenID Connect 的 id_token 方式：只核对 Google 签发的身份，不拿用户数据的访问权，也就不需要客户端密钥
const stateCookie = "pippali_google", minutes = 10;
const certsUrl = process.env.PIPPALI_GOOGLE_CERTS_URL || "https://www.googleapis.com/oauth2/v3/certs";
type Mode = "login" | "link";
const nonceOf = (state: string) => createHash("sha256").update("nonce:" + state).digest("base64url");

let keys: (JsonWebKey & { kid?: string })[] = [], keysAt = 0;
async function publicKey(kid: string) {
  const age = Date.now() - keysAt, found = keys.find((key) => key.kid === kid);
  // Google 会轮换签名密钥：每小时更新一次，遇到没见过的编号最多每分钟重取一次
  if (found && age < 3_600_000) return found;
  if (found || age > 60_000) {
    const response = await fetch(certsUrl, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const value = response?.ok ? await response.json().catch(() => null) : null;
    if (!Array.isArray(value?.keys)) throw new RequestError("工作台所在的机器连不上 Google，请检查网络，或先用密码登录", 502);
    keys = value.keys; keysAt = Date.now();
  }
  return keys.find((key) => key.kid === kid);
}

async function readIdentity(token: unknown, clientId: string, nonce: string): Promise<GoogleIdentity> {
  const invalid = () => new RequestError("Google 返回的登录信息无效，请重新登录", 401);
  if (typeof token !== "string" || token.length > 8000) throw invalid();
  const parts = token.split("."); if (parts.length !== 3) throw invalid();
  let header, claims;
  try { [header, claims] = parts.slice(0, 2).map((part) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"))); } catch { throw invalid(); }
  if (header?.alg !== "RS256" || typeof header.kid !== "string" || !claims) throw invalid();
  const key = await publicKey(header.kid), now = Date.now() / 1000;
  if (!key || key.kty !== "RSA" || !verify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), createPublicKey({ key, format: "jwk" }), Buffer.from(parts[2], "base64url"))) throw invalid();
  if (!["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) || claims.aud !== clientId || claims.nonce !== nonce) throw invalid();
  if (typeof claims.exp !== "number" || claims.exp < now - 60 || typeof claims.iat !== "number" || claims.iat > now + 300) throw invalid();
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255 || typeof claims.email !== "string" || claims.email.length > 254) throw invalid();
  if (claims.email_verified !== true) throw new RequestError("这个 Google 账号的邮箱还没有验证", 403);
  return { sub: claims.sub, email: claims.email };
}

export async function startGoogle(request: Request, mode: unknown) {
  const clientId = googleClientId();
  if (!clientId) throw new RequestError("还没有配置 Google 登录");
  if (mode !== "login" && mode !== "link") throw new RequestError("请求格式无效");
  if (mode === "link" && !await currentViewer()) throw new RequestError("请先登录", 401);
  const state = mode + "." + randomBytes(32).toString("base64url");
  (await cookies()).set(stateCookie, state, { httpOnly: true, sameSite: "lax", secure: isSecure(request), path: "/api/session/google", maxAge: minutes * 60 });
  return { client_id: clientId, state, nonce: nonceOf(state) };
}
export async function finishGoogle(request: Request, body: Record<string, unknown>): Promise<{ mode: Mode | "guest" }> {
  const store = await cookies(), state = store.get(stateCookie)?.value || "", given = typeof body.state === "string" ? body.state : "", clientId = googleClientId();
  store.delete({ name: stateCookie, path: "/api/session/google" });
  if (!clientId || !state || Buffer.byteLength(state) !== Buffer.byteLength(given) || !timingSafeEqual(Buffer.from(state), Buffer.from(given))) throw new RequestError("这次登录已过期，请重新点一次 Google 登录", 400);
  const identity = await readIdentity(body.token, clientId, nonceOf(state)), mode = state.split(".")[0] as Mode;
  if (mode === "link") { await linkGoogle(identity); rememberPlace(identity.sub); return { mode }; }
  within(mainStudio, () => matchGoogle(identity)); // 主工作室的负责人可能用邮箱添加过对方，第一次登录时绑定
  const studio = findPlace(identity.sub, store.get(studioCookie)?.value);
  if (!studio) { await rememberGuest(request, identity); return { mode: "guest" }; }
  await within(studio, async () => { await enterAs(request, memberForGoogle(identity.sub)!); rememberPlace(identity.sub); });
  return { mode };
}
