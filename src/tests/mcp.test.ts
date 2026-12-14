import { env } from "cloudflare:test";

import app from "~/routes/index";

const initializeRequest = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test-client", version: "1.0.0" },
  },
};

describe("Testing /mcp endpoint", () => {
  it("initializeリクエストにサーバー情報を返す", async () => {
    const res = await app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(initializeRequest),
      },
      {},
    );

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("api.newt239.dev");
  });
});

describe("Testing /mcp Discord tools", () => {
  const listTools = async ({
    path = "/mcp",
    authorization,
  }: {
    path?: string;
    authorization?: string;
  }) => {
    const res = await app.request(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(authorization ? { Authorization: authorization } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
      },
      { MCP_URL_KEY: "correct-key" },
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    const data = text.match(/^data: (.*)$/m)?.[1] ?? text;
    const { result } = JSON.parse(data) as { result: { tools: { name: string }[] } };
    return result.tools.map((tool) => tool.name);
  };

  const existingTools = ["annict_library", "annict_unwatched_episodes", "spotify_top_tracks"];

  it("Authorizationヘッダーがない場合はDiscordツールを登録しない", async () => {
    expect(await listTools({})).toEqual(existingTools);
  });

  it("Bearerトークンが誤っている場合はDiscordツールを登録しない", async () => {
    expect(await listTools({ authorization: "Bearer wrong-key" })).toEqual(existingTools);
  });

  it("Bearer形式でない場合はDiscordツールを登録しない", async () => {
    expect(await listTools({ authorization: "correct-key" })).toEqual(existingTools);
  });

  it("クエリパラメータのkeyは受け付けない", async () => {
    expect(await listTools({ path: "/mcp?key=correct-key" })).toEqual(existingTools);
  });

  it("Bearerトークンが正しい場合はDiscordツールを登録する", async () => {
    const names = await listTools({ authorization: "Bearer correct-key" });
    expect(names).toEqual(
      expect.arrayContaining([
        ...existingTools,
        "discord_list_channels",
        "discord_read_messages",
        "discord_send_message",
        "discord_delete_message",
        "discord_create_thread",
      ]),
    );
    expect(names.filter((name) => name.startsWith("discord_"))).toHaveLength(11);
  });

  it("Bearerトークンが正しい場合だけポートフォリオ管理ツールを登録する", async () => {
    expect(await listTools({ authorization: "Bearer wrong-key" })).not.toContain(
      "portfolio_create_work",
    );
    const names = await listTools({ authorization: "Bearer correct-key" });
    expect(names.filter((name) => name.startsWith("portfolio_"))).toHaveLength(21);
  });

  it.each([undefined, "Bearer wrong-key", "Bearer correct-key"])(
    "Authorization: %s ではdiscord_list_guildsを登録しない",
    async (authorization) => {
      expect(await listTools({ authorization })).not.toContain("discord_list_guilds");
    },
  );
});

describe("Testing /mcp portfolio tools", () => {
  const callTool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: "Bearer correct-key",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      },
      { ...env, MCP_URL_KEY: "correct-key" },
    );
    const text = await res.text();
    const { result } = JSON.parse(text.match(/^data: (.*)$/m)?.[1] ?? text) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    return { isError: result.isError ?? false, body: result.content[0].text };
  };

  const article = {
    title: "2025年のふりかえり",
    url: "https://newt239.hatenablog.com/entry/2025/12/31/223530",
    date: "2025-12-31",
    tags: ["ふりかえり"],
  };

  it("記事を作成・一覧・更新・削除できる", async () => {
    const created = await callTool("portfolio_create_article", article);
    expect(created.isError).toBe(false);
    const { id } = JSON.parse(created.body) as { id: number };

    const duplicated = await callTool("portfolio_create_article", article);
    expect(duplicated.isError).toBe(true);
    expect(duplicated.body).toContain("すでに登録されています");

    const listed = await callTool("portfolio_list_articles");
    expect(JSON.parse(listed.body)).toMatchObject([{ id, title: article.title }]);

    const updated = await callTool("portfolio_update_article", { id, ...article, tags: [] });
    expect(JSON.parse(updated.body)).toMatchObject({ id, tags: [] });

    expect(JSON.parse((await callTool("portfolio_delete_article", { id })).body)).toEqual({
      deleted: true,
    });
    expect((await callTool("portfolio_delete_article", { id })).isError).toBe(true);
  });

  it("スライドを作成・一覧・更新・削除できる", async () => {
    const slide = {
      title: "テスト用のスライド",
      url: "https://www.docswell.com/s/newt239/TEST-mcp",
      eventName: "テスト勉強会",
      date: "2027-01-01",
      coverImage: "https://bcdn.docswell.com/page/TEST.jpg?width=640",
    };
    const created = await callTool("portfolio_create_slide", slide);
    expect(created.isError).toBe(false);
    const { id } = JSON.parse(created.body) as { id: number };

    const listed = await callTool("portfolio_list_slides");
    expect(JSON.parse(listed.body)[0]).toMatchObject({ id, eventName: "テスト勉強会" });

    const updated = await callTool("portfolio_update_slide", { id, ...slide, tags: ["LT"] });
    expect(JSON.parse(updated.body)).toMatchObject({ id, tags: ["LT"], eventUrl: null });

    expect(JSON.parse((await callTool("portfolio_delete_slide", { id })).body)).toEqual({
      deleted: true,
    });
  });

  it("画像をアップロードして作品を作成し、参照中の画像は削除できない", async () => {
    const uploaded = await callTool("portfolio_upload_image", {
      name: "mcp.webp",
      contentType: "image/webp",
      data: btoa("abc"),
    });
    expect(JSON.parse(uploaded.body)).toMatchObject({ name: "mcp.webp", size: 3 });

    const created = await callTool("portfolio_create_work", {
      slug: "mcp-work",
      title: "MCP",
      period: "2026.12 -",
      images: [{ src: "mcp.webp", alt: "MCPのバナー" }],
    });
    expect(JSON.parse(created.body)).toMatchObject({ slug: "mcp-work", tech: [] });

    const inUse = await callTool("portfolio_delete_image", { name: "mcp.webp" });
    expect(inUse.isError).toBe(true);
  });

  it("終了年月が開始年月より前のタイムラインはエラーを返す", async () => {
    const res = await callTool("portfolio_create_timeline_item", {
      start: "2025-04",
      end: "2024-03",
      title: "逆転",
    });
    expect(res.isError).toBe(true);
  });
});
