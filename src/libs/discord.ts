import type {
  APIGuildMember,
  APIGuildScheduledEvent,
  APIMessage,
  APIThreadList,
  ChannelType,
  RESTGetAPIGuildChannelsResult,
} from "discord-api-types/v10";

const DISCORD_API_BASE = "https://discord.com/api/v10";

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
};

const discordRequest = async <T>(
  token: string,
  path: string,
  { method = "GET", query, body }: RequestOptions = {},
): Promise<T> => {
  const url = new URL(`${DISCORD_API_BASE}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const init: RequestInit = {
    method,
    headers: {
      Authorization: `Bot ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };

  let res = await fetch(url, init);
  if (res.status === 429) {
    const { retry_after } = (await res.json()) as { retry_after?: number };
    await new Promise((resolve) => setTimeout(resolve, (retry_after ?? 1) * 1000));
    res = await fetch(url, init);
  }

  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(
      `Discord APIの呼び出しに失敗しました（status: ${res.status}, message: ${error?.message ?? res.statusText}）`,
    );
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
};

const formatMessage = (message: APIMessage) => ({
  id: message.id,
  author: {
    id: message.author.id,
    displayName: message.author.global_name ?? message.author.username,
  },
  content: message.content,
  timestamp: message.timestamp,
  attachments: message.attachments.map((attachment) => attachment.url),
  replyTo: message.message_reference?.message_id ?? null,
  threadId: message.thread?.id ?? null,
});

const formatThreads = ({ threads, has_more }: APIThreadList & { has_more?: boolean }) => ({
  threads: threads.map((thread) => ({
    id: thread.id,
    name: "name" in thread ? thread.name : null,
    type: thread.type,
    parentId: "parent_id" in thread ? (thread.parent_id ?? null) : null,
    archived: "thread_metadata" in thread ? (thread.thread_metadata?.archived ?? null) : null,
  })),
  hasMore: has_more ?? false,
});

export const listChannels = async (token: string, guildId: string) => {
  const channels = await discordRequest<RESTGetAPIGuildChannelsResult>(
    token,
    `/guilds/${guildId}/channels`,
  );
  return channels.map((channel) => ({
    id: channel.id,
    name: channel.name,
    type: channel.type,
    parentId: channel.parent_id ?? null,
  }));
};

export const listThreads = async (
  token: string,
  params: { guildId: string; archived?: boolean; channelId?: string },
) => {
  if (!params.archived) {
    return formatThreads(
      await discordRequest<APIThreadList>(token, `/guilds/${params.guildId}/threads/active`),
    );
  }
  if (!params.channelId) {
    throw new Error("アーカイブ済みスレッドを取得するにはchannelIdを指定してください");
  }
  return formatThreads(
    await discordRequest<APIThreadList & { has_more: boolean }>(
      token,
      `/channels/${params.channelId}/threads/archived/public`,
    ),
  );
};

export const readMessages = async (
  token: string,
  channelId: string,
  params: { before?: string; after?: string; around?: string; limit: number },
) => {
  const messages = await discordRequest<APIMessage[]>(token, `/channels/${channelId}/messages`, {
    query: params,
  });
  return {
    messages: messages.map(formatMessage),
    before: messages.length === params.limit ? (messages.at(-1)?.id ?? null) : null,
  };
};

export const getMessage = async (token: string, channelId: string, messageId: string) =>
  formatMessage(
    await discordRequest<APIMessage>(token, `/channels/${channelId}/messages/${messageId}`),
  );

export const searchMembers = async (
  token: string,
  guildId: string,
  params: { query: string; limit: number },
) => {
  const members = await discordRequest<APIGuildMember[]>(
    token,
    `/guilds/${guildId}/members/search`,
    { query: params },
  );
  return members.map((member) => ({
    id: member.user.id,
    username: member.user.username,
    displayName: member.nick ?? member.user.global_name ?? member.user.username,
  }));
};

export const listEvents = async (token: string, guildId: string) => {
  const events = await discordRequest<APIGuildScheduledEvent[]>(
    token,
    `/guilds/${guildId}/scheduled-events`,
  );
  return events.map((event) => ({
    id: event.id,
    name: event.name,
    description: event.description ?? null,
    startTime: event.scheduled_start_time,
    endTime: event.scheduled_end_time ?? null,
    status: event.status,
    channelId: event.channel_id ?? null,
    location: event.entity_metadata?.location ?? null,
  }));
};

export const sendMessage = async (
  token: string,
  channelId: string,
  params: { content: string; replyTo?: string },
) =>
  formatMessage(
    await discordRequest<APIMessage>(token, `/channels/${channelId}/messages`, {
      method: "POST",
      body: {
        content: params.content,
        ...(params.replyTo ? { message_reference: { message_id: params.replyTo } } : {}),
      },
    }),
  );

export const editMessage = async (
  token: string,
  channelId: string,
  messageId: string,
  content: string,
) =>
  formatMessage(
    await discordRequest<APIMessage>(token, `/channels/${channelId}/messages/${messageId}`, {
      method: "PATCH",
      body: { content },
    }),
  );

export const deleteMessage = async (token: string, channelId: string, messageId: string) => {
  await discordRequest<void>(token, `/channels/${channelId}/messages/${messageId}`, {
    method: "DELETE",
  });
};

export const addReaction = async (
  token: string,
  channelId: string,
  messageId: string,
  emoji: string,
) => {
  await discordRequest<void>(
    token,
    `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
    { method: "PUT" },
  );
};

export const createThread = async (
  token: string,
  channelId: string,
  params: { name: string; messageId?: string; autoArchiveDuration?: number },
) => {
  const path = params.messageId
    ? `/channels/${channelId}/messages/${params.messageId}/threads`
    : `/channels/${channelId}/threads`;
  const thread = await discordRequest<{ id: string; name: string; parent_id?: string | null }>(
    token,
    path,
    {
      method: "POST",
      body: {
        name: params.name,
        auto_archive_duration: params.autoArchiveDuration,
        ...(params.messageId ? {} : { type: 11 satisfies ChannelType.PublicThread }),
      },
    },
  );
  return { id: thread.id, name: thread.name, parentId: thread.parent_id ?? null };
};
