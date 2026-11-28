import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addReaction,
  createThread,
  deleteMessage,
  editMessage,
  getMessage,
  listChannels,
  listEvents,
  listThreads,
  readMessages,
  searchMembers,
  sendMessage,
} from "./discord";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const token = "test_discord_token";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const rawMessage = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  channel_id: "c1",
  author: { id: "u1", username: "newt", global_name: "ニュート" },
  content: `message ${id}`,
  timestamp: "2026-11-28T00:00:00.000000+00:00",
  attachments: [{ id: "a1", url: "https://cdn.discordapp.com/a.png" }],
  embeds: [],
  mentions: [],
  ...overrides,
});

const calledUrl = (index = 0) => String(mockFetch.mock.calls[index][0]);
const calledInit = (index = 0) => mockFetch.mock.calls[index][1] as RequestInit;

describe("discord", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.restoreAllMocks();
  });

  it("Botトークンで認証してチャンネル一覧をtypeとparentId付きで返す", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        { id: "cat", name: "カテゴリ", type: 4, parent_id: null, position: 0 },
        { id: "c1", name: "general", type: 0, parent_id: "cat", position: 1 },
      ]),
    );

    const result = await listChannels(token, "g1");

    expect(calledUrl()).toBe("https://discord.com/api/v10/guilds/g1/channels");
    expect(calledInit().headers).toMatchObject({ Authorization: `Bot ${token}` });
    expect(result).toEqual([
      { id: "cat", name: "カテゴリ", type: 4, parentId: null },
      { id: "c1", name: "general", type: 0, parentId: "cat" },
    ]);
  });

  it("archivedを指定しない場合はアクティブなスレッドを取得する", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        threads: [
          {
            id: "t1",
            name: "雑談",
            type: 11,
            parent_id: "c1",
            thread_metadata: { archived: false },
          },
        ],
        members: [],
      }),
    );

    const result = await listThreads(token, { guildId: "g1" });

    expect(calledUrl()).toBe("https://discord.com/api/v10/guilds/g1/threads/active");
    expect(result).toEqual({
      threads: [{ id: "t1", name: "雑談", type: 11, parentId: "c1", archived: false }],
      hasMore: false,
    });
  });

  it("archived=trueの場合はチャンネルのアーカイブ済み公開スレッドを取得する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ threads: [], members: [], has_more: true }));

    const result = await listThreads(token, { guildId: "g1", archived: true, channelId: "c1" });

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/threads/archived/public");
    expect(result.hasMore).toBe(true);
  });

  it("archived=trueでchannelIdがない場合はAPIを呼ばずにエラーにする", async () => {
    await expect(listThreads(token, { guildId: "g1", archived: true })).rejects.toThrow(
      "channelId",
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("メッセージを整形し、件数がlimitに達したら次ページ用のbeforeを返す", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        rawMessage("m2", {
          message_reference: { message_id: "m0" },
          thread: { id: "t1" },
        }),
        rawMessage("m1", { author: { id: "u2", username: "bot", global_name: null } }),
      ]),
    );

    const result = await readMessages(token, "c1", { before: "m3", limit: 2 });

    const url = new URL(calledUrl());
    expect(url.pathname).toBe("/api/v10/channels/c1/messages");
    expect(url.searchParams.get("before")).toBe("m3");
    expect(url.searchParams.get("limit")).toBe("2");
    expect(url.searchParams.has("after")).toBe(false);
    expect(result).toEqual({
      messages: [
        {
          id: "m2",
          author: { id: "u1", displayName: "ニュート" },
          content: "message m2",
          timestamp: "2026-11-28T00:00:00.000000+00:00",
          attachments: ["https://cdn.discordapp.com/a.png"],
          replyTo: "m0",
          threadId: "t1",
        },
        {
          id: "m1",
          author: { id: "u2", displayName: "bot" },
          content: "message m1",
          timestamp: "2026-11-28T00:00:00.000000+00:00",
          attachments: ["https://cdn.discordapp.com/a.png"],
          replyTo: null,
          threadId: null,
        },
      ],
      before: "m1",
    });
  });

  it("件数がlimit未満の場合はbeforeをnullにする", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse([rawMessage("m1")]));

    const result = await readMessages(token, "c1", { limit: 50 });

    expect(result.before).toBeNull();
  });

  it("メッセージを1件取得する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(rawMessage("m1")));

    const result = await getMessage(token, "c1", "m1");

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/messages/m1");
    expect(result.id).toBe("m1");
  });

  it("メンバーをニックネーム優先の表示名で返す", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        { nick: "にゅー", user: { id: "u1", username: "newt", global_name: "ニュート" } },
        { nick: null, user: { id: "u2", username: "alice", global_name: null } },
      ]),
    );

    const result = await searchMembers(token, "g1", { query: "n", limit: 10 });

    const url = new URL(calledUrl());
    expect(url.pathname).toBe("/api/v10/guilds/g1/members/search");
    expect(url.searchParams.get("query")).toBe("n");
    expect(result).toEqual([
      { id: "u1", username: "newt", displayName: "にゅー" },
      { id: "u2", username: "alice", displayName: "alice" },
    ]);
  });

  it("スケジュールイベントを整形して返す", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse([
        {
          id: "e1",
          name: "もくもく会",
          description: null,
          scheduled_start_time: "2026-12-01T10:00:00+00:00",
          scheduled_end_time: null,
          status: 1,
          channel_id: null,
          entity_metadata: { location: "渋谷" },
        },
      ]),
    );

    const result = await listEvents(token, "g1");

    expect(calledUrl()).toBe("https://discord.com/api/v10/guilds/g1/scheduled-events");
    expect(result).toEqual([
      {
        id: "e1",
        name: "もくもく会",
        description: null,
        startTime: "2026-12-01T10:00:00+00:00",
        endTime: null,
        status: 1,
        channelId: null,
        location: "渋谷",
      },
    ]);
  });

  it("replyToを指定するとmessage_referenceを付けて送信する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(rawMessage("m2")));

    await sendMessage(token, "c1", { content: "こんにちは", replyTo: "m1" });

    expect(calledInit().method).toBe("POST");
    expect(JSON.parse(calledInit().body as string)).toEqual({
      content: "こんにちは",
      message_reference: { message_id: "m1" },
    });
  });

  it("replyToがない場合はmessage_referenceを付けない", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(rawMessage("m2")));

    await sendMessage(token, "c1", { content: "こんにちは" });

    expect(JSON.parse(calledInit().body as string)).toEqual({ content: "こんにちは" });
  });

  it("メッセージをPATCHで編集する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(rawMessage("m1")));

    await editMessage(token, "c1", "m1", "編集後");

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/messages/m1");
    expect(calledInit().method).toBe("PATCH");
    expect(JSON.parse(calledInit().body as string)).toEqual({ content: "編集後" });
  });

  it("204のレスポンスでもメッセージを削除できる", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await deleteMessage(token, "c1", "m1");

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/messages/m1");
    expect(calledInit().method).toBe("DELETE");
  });

  it("絵文字をURLエンコードしてリアクションを付ける", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await addReaction(token, "c1", "m1", "👍");

    expect(calledUrl()).toBe(
      `https://discord.com/api/v10/channels/c1/messages/m1/reactions/${encodeURIComponent("👍")}/@me`,
    );
    expect(calledInit().method).toBe("PUT");
  });

  it("messageIdがない場合はチャンネルに公開スレッドを作成する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ id: "t1", name: "新スレ", parent_id: "c1" }));

    const result = await createThread(token, "c1", { name: "新スレ" });

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/threads");
    expect(JSON.parse(calledInit().body as string)).toEqual({ name: "新スレ", type: 11 });
    expect(result).toEqual({ id: "t1", name: "新スレ", parentId: "c1" });
  });

  it("messageIdを指定するとメッセージを起点にスレッドを作成する", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ id: "m1", name: "新スレ", parent_id: "c1" }));

    await createThread(token, "c1", { name: "新スレ", messageId: "m1", autoArchiveDuration: 60 });

    expect(calledUrl()).toBe("https://discord.com/api/v10/channels/c1/messages/m1/threads");
    expect(JSON.parse(calledInit().body as string)).toEqual({
      name: "新スレ",
      auto_archive_duration: 60,
    });
  });

  it("429が返ったらretry_after秒待って1回だけ再試行する", async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      callback: () => void,
    ) => {
      callback();
      return 0;
    }) as typeof setTimeout);
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse({ message: "You are being rate limited.", retry_after: 1.5 }, 429),
      )
      .mockResolvedValueOnce(jsonResponse([]));

    await expect(listChannels(token, "g1")).resolves.toEqual([]);
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 1500);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("再試行でも429の場合はそれ以上再試行せずエラーにする", async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse({ message: "You are being rate limited.", retry_after: 0 }, 429),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: "You are being rate limited.", retry_after: 0 }, 429),
      );

    await expect(listChannels(token, "g1")).rejects.toThrow("status: 429");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("Discord APIのエラーはstatusとmessageを含む日本語のエラーにする", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ message: "Missing Access", code: 50001 }, 403));

    await expect(getMessage(token, "c1", "m1")).rejects.toThrow(
      "Discord APIの呼び出しに失敗しました（status: 403, message: Missing Access）",
    );
  });
});
