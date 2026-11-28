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
  const listTools = async (path: string) => {
    const res = await app.request(
      path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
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

  it("keyがない場合はDiscordツールを登録しない", async () => {
    const names = await listTools("/mcp");
    expect(names).toContain("annict_library");
    expect(names.some((name) => name.startsWith("discord_"))).toBe(false);
  });

  it("keyが誤っている場合はDiscordツールを登録しない", async () => {
    const names = await listTools("/mcp?key=wrong-key");
    expect(names).toEqual(["annict_library", "annict_unwatched_episodes", "spotify_top_tracks"]);
  });

  it("keyが正しい場合はDiscordツールを登録する", async () => {
    const names = await listTools("/mcp?key=correct-key");
    expect(names).toEqual(
      expect.arrayContaining([
        "annict_library",
        "discord_list_channels",
        "discord_read_messages",
        "discord_send_message",
        "discord_delete_message",
        "discord_create_thread",
      ]),
    );
    expect(names.filter((name) => name.startsWith("discord_"))).toHaveLength(11);
  });

  it.each(["/mcp", "/mcp?key=wrong-key", "/mcp?key=correct-key"])(
    "%s ではdiscord_list_guildsを登録しない",
    async (path) => {
      expect(await listTools(path)).not.toContain("discord_list_guilds");
    },
  );
});
