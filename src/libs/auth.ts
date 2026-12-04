import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

import type { AdminEnv, AdminUser, Bindings } from "~/types/bindings";

import type { Context } from "hono";

export const SESSION_COOKIE = "newt239_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

type SessionRow = {
  github_id: number;
  login: string;
  avatar_url: string | null;
};

export const hashToken = async (token: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const randomToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

export const isAllowedGithubId = (env: Bindings, githubId: number) =>
  env.ALLOWED_GITHUB_IDS.split(",")
    .map((id) => id.trim())
    .includes(String(githubId));

const cookieOptions = <E extends { Bindings: Bindings }>(c: Context<E>) => ({
  path: "/",
  httpOnly: true,
  secure: new URL(c.req.url).protocol === "https:",
  sameSite: "Lax" as const,
  ...(c.env.COOKIE_DOMAIN ? { domain: c.env.COOKIE_DOMAIN } : {}),
});

export const createSession = async (c: Context<{ Bindings: Bindings }>, user: AdminUser) => {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  await c.env.DB.prepare(
    "INSERT INTO sessions (token_hash, github_id, login, avatar_url, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(await hashToken(token), user.githubId, user.login, user.avatarUrl, expiresAt)
    .run();
  setCookie(c, SESSION_COOKIE, token, { ...cookieOptions(c), maxAge: SESSION_TTL_SECONDS });
};

export const findSessionUser = async <E extends { Bindings: Bindings }>(
  c: Context<E>,
): Promise<AdminUser | null> => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const row = await c.env.DB.prepare(
    "SELECT github_id, login, avatar_url FROM sessions WHERE token_hash = ? AND expires_at > ?",
  )
    .bind(await hashToken(token), new Date().toISOString())
    .first<SessionRow>();
  if (!row || !isAllowedGithubId(c.env, row.github_id)) return null;
  return { githubId: row.github_id, login: row.login, avatarUrl: row.avatar_url };
};

export const destroySession = async (c: Context<{ Bindings: Bindings }>) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await hashToken(token))
      .run();
  }
  deleteCookie(c, SESSION_COOKIE, cookieOptions(c));
};

// 他オリジンからの書き込みは CORS のプリフライトで弾かれるよう、カスタムヘッダーを必須にする
export const ADMIN_REQUEST_HEADER = "X-Admin-Request";

export const requireAdmin = createMiddleware<AdminEnv>(async (c, next) => {
  const user = await findSessionUser(c);
  if (!user) return c.json({ message: "ログインが必要です" }, 401);
  if (c.req.method !== "GET" && c.req.header(ADMIN_REQUEST_HEADER) !== "1") {
    return c.json({ message: `${ADMIN_REQUEST_HEADER} ヘッダーが必要です` }, 403);
  }
  c.set("user", user);
  await next();
});
