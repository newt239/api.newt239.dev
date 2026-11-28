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

  it.each([undefined, "Bearer wrong-key", "Bearer correct-key"])(
    "Authorization: %s ではdiscord_list_guildsを登録しない",
    async (authorization) => {
      expect(await listTools({ authorization })).not.toContain("discord_list_guilds");
    },
  );
});
