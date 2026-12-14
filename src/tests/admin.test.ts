import { env } from "cloudflare:test";

import { ADMIN_REQUEST_HEADER, hashToken, SESSION_COOKIE } from "~/libs/auth";
import app from "~/routes/index";

const ALLOWED_ID = 51036153;

const createSessionCookie = async (githubId = ALLOWED_ID) => {
  const token = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, github_id, login, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(await hashToken(token), githubId, "newt239", new Date(Date.now() + 60_000).toISOString())
    .run();
  return `${SESSION_COOKIE}=${token}`;
};

const adminRequest = (cookie: string, path: string, method = "GET", body?: unknown) =>
  app.request(
    path,
    {
      method,
      headers: {
        Cookie: cookie,
        [ADMIN_REQUEST_HEADER]: "1",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );

const uploadImage = (cookie: string, name: string) => {
  const form = new FormData();
  form.append("file", new File([new Uint8Array([1, 2, 3])], name, { type: "image/webp" }));
  return app.request(
    "/admin/images",
    { method: "POST", headers: { Cookie: cookie, [ADMIN_REQUEST_HEADER]: "1" }, body: form },
    env,
  );
};

const work = {
  title: "GingaUI",
  period: "2024.08 -",
  tech: ["React"],
  github: "newt239/ginga-ui",
  images: [{ src: "ginga.webp", alt: "GingaUI のバナー" }],
  body: "## 特徴\n\n本文",
};

describe("管理 API の認証", () => {
  it("Cookie がなければ 401 を返す", async () => {
    const res = await app.request("/admin/works", { method: "POST" }, env);
    expect(res.status).toBe(401);
  });

  it("許可されていない GitHub ID のセッションは 401 を返す", async () => {
    const cookie = await createSessionCookie(1);
    const res = await app.request("/auth/me", { headers: { Cookie: cookie } }, env);
    expect(res.status).toBe(401);
  });

  it("書き込みに専用ヘッダーがなければ 403 を返す", async () => {
    const cookie = await createSessionCookie();
    const res = await app.request(
      "/admin/timeline",
      { method: "POST", headers: { Cookie: cookie } },
      env,
    );
    expect(res.status).toBe(403);
  });

  it("ログアウトするとセッションが無効になる", async () => {
    const cookie = await createSessionCookie();
    const me = await app.request("/auth/me", { headers: { Cookie: cookie } }, env);
    expect(await me.json()).toMatchObject({ githubId: ALLOWED_ID, login: "newt239" });
    const logout = await app.request(
      "/auth/logout",
      { method: "POST", headers: { Cookie: cookie } },
      env,
    );
    expect(logout.status).toBe(204);
    const after = await app.request("/auth/me", { headers: { Cookie: cookie } }, env);
    expect(after.status).toBe(401);
  });

  it("許可されていないオリジンへのリダイレクトを拒否する", async () => {
    const res = await app.request("/auth/github/login?redirect_to=https://evil.example/", {}, env);
    expect(res.status).toBe(400);
  });

  it("許可リストの 2 つ目以降のオリジンにもリダイレクトできる", async () => {
    const res = await app.request(
      "/auth/github/login?redirect_to=https://fernweh.newt239.dev/",
      {},
      {
        ...env,
        ALLOWED_REDIRECT_ORIGINS: "https://admin.newt239.dev, https://fernweh.newt239.dev",
      },
    );
    expect(res.status).toBe(302);
  });

  it("GitHub の認可画面へ state 付きでリダイレクトする", async () => {
    const res = await app.request(
      `/auth/github/login?redirect_to=${encodeURIComponent(`${env.ALLOWED_REDIRECT_ORIGINS.split(",")[0]}/works`)}`,
      {},
      env,
    );
    expect(res.status).toBe(302);
    const location = new URL(res.headers.get("Location")!);
    expect(location.origin).toBe("https://github.com");
    expect(location.searchParams.get("state")).toBeTruthy();
    expect(res.headers.get("Set-Cookie")).toContain(location.searchParams.get("state"));
  });

  it("state が一致しないコールバックを拒否する", async () => {
    const res = await app.request(
      "/auth/github/callback?code=x&state=y",
      { headers: { Cookie: "newt239_oauth_state=z|https://admin.newt239.dev/" } },
      env,
    );
    expect(res.status).toBe(400);
  });
});

describe("作品の管理", () => {
  it("画像をアップロードして作品を作成・更新・削除できる", async () => {
    const cookie = await createSessionCookie();
    expect((await uploadImage(cookie, "ginga.webp")).status).toBe(201);
    expect((await uploadImage(cookie, "ginga.webp")).status).toBe(409);

    const created = await adminRequest(cookie, "/admin/works", "POST", {
      slug: "ginga-ui",
      ...work,
    });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ slug: "ginga-ui", order: null, url: null });

    const duplicated = await adminRequest(cookie, "/admin/works", "POST", {
      slug: "ginga-ui",
      ...work,
    });
    expect(duplicated.status).toBe(409);

    const list = await app.request("/works", {}, env);
    expect(await list.json()).toMatchObject([{ slug: "ginga-ui", body: work.body }]);

    const updated = await adminRequest(cookie, "/admin/works/ginga-ui", "PUT", {
      ...work,
      order: 1,
    });
    expect(await updated.json()).toMatchObject({ order: 1 });

    const image = await app.request("/images/ginga.webp", {}, env);
    expect(image.headers.get("Content-Type")).toBe("image/webp");

    const inUse = await adminRequest(cookie, "/admin/images/ginga.webp", "DELETE");
    expect(inUse.status).toBe(409);

    expect((await adminRequest(cookie, "/admin/works/ginga-ui", "DELETE")).status).toBe(204);
    expect((await app.request("/works/ginga-ui", {}, env)).status).toBe(404);
    expect((await adminRequest(cookie, "/admin/images/ginga.webp", "DELETE")).status).toBe(204);
  });

  it("本文から参照している画像は削除できない", async () => {
    const cookie = await createSessionCookie();
    await uploadImage(cookie, "ginga.webp");
    await uploadImage(cookie, "inline.webp");
    await adminRequest(cookie, "/admin/works", "POST", {
      slug: "inline",
      ...work,
      body: "![図](/images/inline.webp)",
    });
    const res = await adminRequest(cookie, "/admin/images/inline.webp", "DELETE");
    expect(res.status).toBe(409);
  });

  it("存在しない画像を参照する作品は作成できない", async () => {
    const cookie = await createSessionCookie();
    const res = await adminRequest(cookie, "/admin/works", "POST", {
      slug: "missing",
      ...work,
      images: [{ src: "missing.webp", alt: "存在しない画像" }],
    });
    expect(res.status).toBe(400);
  });

  it("不正な period を拒否する", async () => {
    const cookie = await createSessionCookie();
    const res = await adminRequest(cookie, "/admin/works", "POST", {
      slug: "bad-period",
      ...work,
      period: "2024/08",
    });
    expect(res.status).toBe(400);
  });
});

describe("タイムラインの管理", () => {
  it("項目を作成・更新・削除できる", async () => {
    const cookie = await createSessionCookie();
    const created = await adminRequest(cookie, "/admin/timeline", "POST", {
      start: "2024-07",
      end: "present",
      title: "CA Tech lounge 会員",
    });
    expect(created.status).toBe(201);
    const { id } = await created.json<{ id: number }>();

    const updated = await adminRequest(cookie, `/admin/timeline/${id}`, "PUT", {
      start: "2024-07",
      end: "2025-03",
      title: "CA Tech lounge 会員",
      src: "https://example.com/",
    });
    expect(await updated.json()).toMatchObject({ id, end: "2025-03", src: "https://example.com/" });

    const list = await app.request("/timeline", {}, env);
    expect(await list.json()).toMatchObject([{ id, title: "CA Tech lounge 会員" }]);

    expect((await adminRequest(cookie, `/admin/timeline/${id}`, "DELETE")).status).toBe(204);
    expect((await adminRequest(cookie, `/admin/timeline/${id}`, "DELETE")).status).toBe(404);
  });

  it("終了年月が開始年月より前なら拒否する", async () => {
    const cookie = await createSessionCookie();
    const res = await adminRequest(cookie, "/admin/timeline", "POST", {
      start: "2025-04",
      end: "2024-03",
      title: "逆転",
    });
    expect(res.status).toBe(400);
  });
});

describe("記事の管理", () => {
  const article = {
    title: "2025年のふりかえり",
    url: "https://newt239.hatenablog.com/entry/2025/12/31/223530",
    date: "2025-12-31",
    tags: ["ふりかえり", " ふりかえり ", "日記"],
  };

  it("タグ付きの記事を作成・更新・削除できる", async () => {
    const cookie = await createSessionCookie();
    const created = await adminRequest(cookie, "/admin/articles", "POST", article);
    expect(created.status).toBe(201);
    const { id, tags } = await created.json<{ id: number; tags: string[] }>();
    expect(tags).toEqual(["ふりかえり", "日記"]);

    const duplicated = await adminRequest(cookie, "/admin/articles", "POST", article);
    expect(duplicated.status).toBe(409);

    const updated = await adminRequest(cookie, `/admin/articles/${id}`, "PUT", {
      ...article,
      tags: [],
    });
    expect(await updated.json()).toMatchObject({ id, tags: [] });

    const list = await app.request("/articles", {}, env);
    expect(await list.json()).toMatchObject([{ id, date: "2025-12-31" }]);

    expect((await adminRequest(cookie, `/admin/articles/${id}`, "DELETE")).status).toBe(204);
  });

  it("他の記事と同じ URL には更新できない", async () => {
    const cookie = await createSessionCookie();
    await adminRequest(cookie, "/admin/articles", "POST", article);
    const other = await adminRequest(cookie, "/admin/articles", "POST", {
      ...article,
      url: "https://zenn.dev/newt_st21/articles/introducing-oxfmt",
    });
    const { id } = await other.json<{ id: number }>();
    const res = await adminRequest(cookie, `/admin/articles/${id}`, "PUT", article);
    expect(res.status).toBe(409);
  });

  it("不正な日付を拒否する", async () => {
    const cookie = await createSessionCookie();
    const res = await adminRequest(cookie, "/admin/articles", "POST", {
      ...article,
      date: "2025/12/31",
    });
    expect(res.status).toBe(400);
  });
});

describe("スライドの管理", () => {
  const slide = {
    title: "テスト用のスライド",
    url: "https://www.docswell.com/s/newt239/TEST-admin",
    eventName: "テスト勉強会",
    eventUrl: "https://example.connpass.com/event/1/",
    date: "2027-01-01",
    coverImage: "https://bcdn.docswell.com/page/TEST.jpg?width=640",
    tags: ["LT", " LT "],
  };

  it("登録済みのドクセルのスライドを登壇日の新しい順に返す", async () => {
    const res = await app.request("/slides", {}, env);
    expect(await res.json()).toMatchObject([
      { title: "WCAG 3の現在地", eventName: "フロントエンドカンファレンス東京2026" },
      { date: "2026-07-27", eventName: "雑LT_study" },
    ]);
  });

  it("スライドを作成・更新・削除できる", async () => {
    const cookie = await createSessionCookie();
    const created = await adminRequest(cookie, "/admin/slides", "POST", slide);
    expect(created.status).toBe(201);
    const { id, tags } = await created.json<{ id: number; tags: string[] }>();
    expect(tags).toEqual(["LT"]);

    expect((await adminRequest(cookie, "/admin/slides", "POST", slide)).status).toBe(409);

    const updated = await adminRequest(cookie, `/admin/slides/${id}`, "PUT", {
      ...slide,
      eventUrl: null,
    });
    expect(await updated.json()).toMatchObject({
      id,
      eventUrl: null,
      coverImage: slide.coverImage,
    });

    const list = await app.request("/slides", {}, env);
    expect((await list.json<{ id: number }[]>())[0]).toMatchObject({ id, date: "2027-01-01" });

    expect((await adminRequest(cookie, `/admin/slides/${id}`, "DELETE")).status).toBe(204);
    expect((await adminRequest(cookie, `/admin/slides/${id}`, "DELETE")).status).toBe(404);
  });

  it("カバー画像が URL でなければ拒否する", async () => {
    const cookie = await createSessionCookie();
    const res = await adminRequest(cookie, "/admin/slides", "POST", {
      ...slide,
      coverImage: "cover.webp",
    });
    expect(res.status).toBe(400);
  });

  it("カバーに使っている画像は削除できない", async () => {
    const cookie = await createSessionCookie();
    await uploadImage(cookie, "slide-cover.webp");
    await adminRequest(cookie, "/admin/slides", "POST", {
      ...slide,
      coverImage: "https://api.newt239.dev/images/slide-cover.webp",
    });
    const res = await adminRequest(cookie, "/admin/images/slide-cover.webp", "DELETE");
    expect(res.status).toBe(409);
  });
});
