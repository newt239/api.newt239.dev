import { StreamableHTTPTransport } from "@hono/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Hono } from "hono";
import { z } from "zod";

import { getLibraryWorks, getUnwatchedEpisodes } from "~/libs/annict";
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
} from "~/libs/discord";
import { getMyTopTracks } from "~/libs/spotify";
import { registerPortfolioTools } from "~/routes/mcp/portfolio-tools";

import type { Bindings } from "~/types/bindings";

const GUILD_ID_DESCRIPTION =
  "DiscordサーバーのID。サーバー一覧を取得するツールはないため、ユーザーから伝えてもらう必要があります。";
const CHANNEL_ID_DESCRIPTION =
  "チャンネルまたはスレッドのID。discord_list_channels（スレッドはdiscord_list_threads）で取得できます。";

const toText = (result: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
});

const isValidKey = async (key: string | undefined, expected: string | undefined) => {
  if (!key || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all(
    [key, expected].map((value) => crypto.subtle.digest("SHA-256", encoder.encode(value))),
  );
  // tsconfig の DOM lib の型が優先され Workers 拡張の timingSafeEqual が見えないため補う
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual: (a: ArrayBuffer, b: ArrayBuffer) => boolean;
  };
  return subtle.timingSafeEqual(a, b);
};

const registerDiscordTools = (server: McpServer, token: string) => {
  const guildId = z.string().describe(GUILD_ID_DESCRIPTION);
  const channelId = z.string().describe(CHANNEL_ID_DESCRIPTION);
  const messageId = z.string().describe("メッセージのID。discord_read_messagesで取得できます。");

  server.registerTool(
    "discord_list_channels",
    {
      title: "Discordのチャンネル一覧を取得",
      description:
        "指定したDiscordサーバーのチャンネル一覧を取得します。typeはチャンネル種別（0=テキスト / 2=ボイス / 4=カテゴリ / 5=アナウンス / 15=フォーラム など）、parentIdは所属カテゴリのIDです。guildIdはユーザーから伝えてもらう必要があります。",
      inputSchema: { guildId },
      annotations: { readOnlyHint: true },
    },
    async ({ guildId }) => toText(await listChannels(token, guildId)),
  );

  server.registerTool(
    "discord_list_threads",
    {
      title: "Discordのスレッド一覧を取得",
      description:
        "指定したDiscordサーバーのアクティブなスレッド一覧を取得します。archived=trueとchannelIdを指定すると、そのチャンネルのアーカイブ済み公開スレッドを取得します。guildIdはユーザーから伝えてもらう必要があり、channelIdはdiscord_list_channelsで取得できます。スレッドのメッセージはdiscord_read_messagesで読めます。",
      inputSchema: {
        guildId,
        archived: z
          .boolean()
          .optional()
          .describe("trueでアーカイブ済み公開スレッドを取得する。channelIdが必要。"),
        channelId: channelId.optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (params) => toText(await listThreads(token, params)),
  );

  server.registerTool(
    "discord_read_messages",
    {
      title: "Discordのメッセージを取得",
      description:
        "指定したチャンネルまたはスレッドのメッセージを新しい順に取得します。before・after・aroundはいずれか1つだけ指定できます。レスポンスのbeforeを次回のbeforeに指定すると、さらに古いメッセージを取得できます。channelIdはdiscord_list_channels（スレッドはdiscord_list_threads）で取得できます。",
      inputSchema: {
        channelId,
        before: z.string().optional().describe("指定したメッセージIDより前のメッセージを取得"),
        after: z.string().optional().describe("指定したメッセージIDより後のメッセージを取得"),
        around: z.string().optional().describe("指定したメッセージIDの前後のメッセージを取得"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(50)
          .describe("取得件数（1〜100、デフォルト50）"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ channelId, ...params }) => toText(await readMessages(token, channelId, params)),
  );

  server.registerTool(
    "discord_get_message",
    {
      title: "Discordのメッセージを1件取得",
      description:
        "指定したチャンネルのメッセージを1件取得します。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: { channelId, messageId },
      annotations: { readOnlyHint: true },
    },
    async ({ channelId, messageId }) => toText(await getMessage(token, channelId, messageId)),
  );

  server.registerTool(
    "discord_search_members",
    {
      title: "Discordのメンバーを検索",
      description:
        "指定したDiscordサーバーのメンバーを、ユーザー名またはニックネームの前方一致で検索します。guildIdはユーザーから伝えてもらう必要があります。",
      inputSchema: {
        guildId,
        query: z.string().min(1).describe("ユーザー名またはニックネームの先頭部分"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(1000)
          .default(10)
          .describe("取得件数（1〜1000、デフォルト10）"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ guildId, ...params }) => toText(await searchMembers(token, guildId, params)),
  );

  server.registerTool(
    "discord_list_events",
    {
      title: "Discordのイベント一覧を取得",
      description:
        "指定したDiscordサーバーのスケジュールイベント一覧を取得します。statusは1=予定 / 2=開催中 / 3=終了 / 4=中止です。guildIdはユーザーから伝えてもらう必要があります。",
      inputSchema: { guildId },
      annotations: { readOnlyHint: true },
    },
    async ({ guildId }) => toText(await listEvents(token, guildId)),
  );

  server.registerTool(
    "discord_send_message",
    {
      title: "Discordにメッセージを送信",
      description:
        "指定したチャンネルまたはスレッドにメッセージを送信します。replyToにメッセージIDを指定すると、そのメッセージへの返信になります。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: {
        channelId,
        content: z.string().min(1).max(2000).describe("送信する本文（2000文字以内）"),
        replyTo: z.string().optional().describe("返信先のメッセージID"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ channelId, ...params }) => toText(await sendMessage(token, channelId, params)),
  );

  server.registerTool(
    "discord_edit_message",
    {
      title: "Discordのメッセージを編集",
      description:
        "Botが送信したメッセージの本文を編集します。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: {
        channelId,
        messageId,
        content: z.string().min(1).max(2000).describe("編集後の本文（2000文字以内）"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ channelId, messageId, content }) =>
      toText(await editMessage(token, channelId, messageId, content)),
  );

  server.registerTool(
    "discord_delete_message",
    {
      title: "Discordのメッセージを削除",
      description:
        "指定したメッセージを削除します。削除したメッセージは元に戻せません。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: { channelId, messageId },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ channelId, messageId }) => {
      await deleteMessage(token, channelId, messageId);
      return toText({ deleted: true });
    },
  );

  server.registerTool(
    "discord_add_reaction",
    {
      title: "Discordのメッセージにリアクション",
      description:
        "指定したメッセージにBotとしてリアクションを付けます。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: {
        channelId,
        messageId,
        emoji: z
          .string()
          .min(1)
          .describe(
            "Unicode絵文字（例: 👍）、またはカスタム絵文字の「名前:ID」（例: newt:123456）",
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ channelId, messageId, emoji }) => {
      await addReaction(token, channelId, messageId, emoji);
      return toText({ added: true });
    },
  );

  server.registerTool(
    "discord_create_thread",
    {
      title: "Discordにスレッドを作成",
      description:
        "指定したチャンネルに公開スレッドを作成します。messageIdを指定すると、そのメッセージを起点にスレッドを作成します。作成したスレッドへの投稿はdiscord_send_messageにスレッドIDを指定します。channelIdはdiscord_list_channelsで取得できます。",
      inputSchema: {
        channelId,
        name: z.string().min(1).max(100).describe("スレッド名（100文字以内）"),
        messageId: messageId.optional(),
        autoArchiveDuration: z
          .union([z.literal(60), z.literal(1440), z.literal(4320), z.literal(10080)])
          .optional()
          .describe("自動アーカイブまでの分数（60 / 1440 / 4320 / 10080）"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ channelId, ...params }) => toText(await createThread(token, channelId, params)),
  );
};

const createMcpServer = (env: Bindings, isAuthorized: boolean): McpServer => {
  const server = new McpServer({
    name: "api.newt239.dev",
    version: "1.0.0",
  });

  server.registerTool(
    "annict_library",
    {
      title: "Annictの視聴ライブラリを取得",
      description:
        "newtがAnnictで登録しているアニメ作品をステータス別（watching=見ている / watched=見た など）に取得します。orderByで並び替え、currentSeason=trueで今期の作品のみに絞り込めます。カーソルページングに対応しています。nextEpisodeNumberは古い作品などでnullになることがあり、nullでも次のエピソードがある場合があります。次のエピソードの有無はnextEpisodeNumberTextで判定してください。",
      inputSchema: {
        state: z
          .enum(["watching", "watched", "wanna_watch", "on_hold", "stop_watching"])
          .default("watching")
          .describe("取得する視聴ステータス。未指定の場合はwatching。"),
        orderBy: z
          .enum(["annictId", "watchersCount", "titleEn", "season"])
          .optional()
          .describe("並び替えの基準。season=放送年+季節（古い順）。未指定の場合はAnnictの登録順。"),
        order: z
          .enum(["asc", "desc"])
          .default("asc")
          .describe("並び順（asc=昇順 / desc=降順）。orderBy指定時のみ有効。"),
        currentSeason: z
          .boolean()
          .optional()
          .describe("trueを指定するとリクエスト時点のクール（今期）の作品のみ取得する。"),
        first: z
          .number()
          .int()
          .min(1)
          .max(100)
          .default(50)
          .describe("取得件数（1〜100、デフォルト50）"),
        after: z
          .string()
          .optional()
          .describe("次ページ取得用のカーソル（pageInfo.endCursorを指定）"),
      },
    },
    async ({ state, orderBy, order, currentSeason, first, after }) => {
      const result = await getLibraryWorks(env.ANNICT_API_TOKEN, {
        state,
        orderBy,
        order,
        currentSeason,
        first,
        after,
      });
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.registerTool(
    "annict_unwatched_episodes",
    {
      title: "Annictの放送済み未視聴エピソードを取得",
      description:
        "newtがAnnictで「見てる」に登録している作品のうち、放送済みでまだ見ていないエピソードを作品ごとにまとめて返します。「今見終わっていないアニメは？」「溜まっているアニメは？」といった質問に使います。ライブラリでチャンネルを選んでいない作品は含まれないため、その作品の次の話数はannict_libraryで確認してください。",
    },
    async () => {
      const result = await getUnwatchedEpisodes(env.ANNICT_API_TOKEN);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.registerTool(
    "spotify_top_tracks",
    {
      title: "Spotifyのトップトラックを取得",
      description:
        "newtのSpotify短期間（直近約4週間）のトップトラックを最大50曲取得します。曲名・アーティスト・人気度・リンクなどを含みます。",
    },
    async () => {
      const tracks = await getMyTopTracks(
        env.SPOTIFY_CLIENT_ID,
        env.SPOTIFY_CLIENT_SECRET,
        env.REFRESH_TOKEN,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(tracks) }],
      };
    },
  );

  if (isAuthorized) {
    registerDiscordTools(server, env.DISCORD_TOKEN);
    registerPortfolioTools(server, env);
  }

  return server;
};

const app = new Hono<{ Bindings: Bindings }>();

app.all("/", async (c) => {
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  const server = createMcpServer(c.env, await isValidKey(token, c.env.MCP_URL_KEY));
  const transport = new StreamableHTTPTransport();
  await server.connect(transport);
  return transport.handleRequest(c);
});

export default app;
