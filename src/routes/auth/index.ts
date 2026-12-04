import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import {
  createSession,
  destroySession,
  findSessionUser,
  isAllowedGithubId,
  randomToken,
} from "~/libs/auth";

import type { Bindings } from "~/types/bindings";

import type { Context } from "hono";

const STATE_COOKIE = "newt239_oauth_state";
const USER_AGENT = "api.newt239.dev";

type GithubUser = { id: number; login: string; avatar_url: string | null };

const allowedOrigins = (env: Bindings) =>
  env.ALLOWED_REDIRECT_ORIGINS.split(",").map((origin) => new URL(origin.trim()).origin);

const isAllowedRedirect = (env: Bindings, redirectTo: string) =>
  URL.canParse(redirectTo) && allowedOrigins(env).includes(new URL(redirectTo).origin);

const callbackUrl = (c: Context<{ Bindings: Bindings }>) =>
  new URL("/auth/github/callback", c.req.url).toString();

const stateCookieOptions = (c: Context<{ Bindings: Bindings }>) => ({
  path: "/auth/github",
  httpOnly: true,
  secure: new URL(c.req.url).protocol === "https:",
  sameSite: "Lax" as const,
});

const app = new Hono<{ Bindings: Bindings }>();

app.get("/github/login", (c) => {
  const redirectTo = c.req.query("redirect_to") ?? allowedOrigins(c.env)[0]!;
  if (!isAllowedRedirect(c.env, redirectTo)) {
    return c.json({ message: "redirect_to が許可されていないオリジンです" }, 400);
  }
  const state = randomToken();
  setCookie(c, STATE_COOKIE, `${state}|${redirectTo}`, {
    ...stateCookieOptions(c),
    maxAge: 600,
  });
  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", c.env.GITHUB_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", callbackUrl(c));
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("allow_signup", "false");
  return c.redirect(authorizeUrl.toString());
});

app.get("/github/callback", async (c) => {
  const stored = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, stateCookieOptions(c));
  const separator = stored?.indexOf("|") ?? -1;
  const code = c.req.query("code");
  if (!stored || separator < 0 || !code || stored.slice(0, separator) !== c.req.query("state")) {
    return c.json({ message: "OAuth の state が一致しません" }, 400);
  }
  const redirectTo = stored.slice(separator + 1);
  if (!isAllowedRedirect(c.env, redirectTo)) {
    return c.json({ message: "redirect_to が許可されていないオリジンです" }, 400);
  }

  const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: c.env.GITHUB_CLIENT_ID,
      client_secret: c.env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: callbackUrl(c),
    }),
  });
  const { access_token: accessToken } = await tokenResponse.json<{ access_token?: string }>();
  if (!accessToken) {
    return c.json({ message: "GitHub のアクセストークンを取得できませんでした" }, 502);
  }

  const userResponse = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": USER_AGENT,
    },
  });
  if (!userResponse.ok) {
    return c.json({ message: "GitHub のユーザー情報を取得できませんでした" }, 502);
  }
  const githubUser = await userResponse.json<GithubUser>();
  if (!isAllowedGithubId(c.env, githubUser.id)) {
    return c.json({ message: "このアカウントには管理権限がありません" }, 403);
  }

  await createSession(c, {
    githubId: githubUser.id,
    login: githubUser.login,
    avatarUrl: githubUser.avatar_url,
  });
  return c.redirect(redirectTo);
});

app.get("/me", async (c) => {
  const user = await findSessionUser(c);
  if (!user) return c.json({ message: "ログインしていません" }, 401);
  return c.json(user);
});

app.post("/logout", async (c) => {
  await destroySession(c);
  return c.body(null, 204);
});

export default app;
