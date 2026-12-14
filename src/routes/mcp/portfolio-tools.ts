import { z } from "zod";

import { articleInputSchema, listArticles } from "~/libs/articles";
import { listSlides, slideInputSchema } from "~/libs/slides";
import { listTimeline, timelineInputSchema } from "~/libs/timeline";
import { listWorks, workCreateSchema, workInputSchema } from "~/libs/works";
import articlesRoute from "~/routes/admin/articles";
import deployRoute from "~/routes/admin/deploy";
import imagesRoute from "~/routes/admin/images";
import slidesRoute from "~/routes/admin/slides";
import timelineRoute from "~/routes/admin/timeline";
import worksRoute from "~/routes/admin/works";

import type { Bindings } from "~/types/bindings";

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

type AdminRoute = {
  request: (path: string, init: RequestInit, env: Bindings) => Response | Promise<Response>;
};

const toText = (result: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  isError,
});

// 検証や重複チェックを管理画面と揃えるため、管理 API のルートをそのまま呼ぶ
const callAdmin = async (
  route: AdminRoute,
  env: Bindings,
  path: string,
  init: RequestInit & { json?: unknown } = {},
) => {
  const { json, ...rest } = init;
  const response = await route.request(
    path,
    json === undefined
      ? rest
      : { ...rest, headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) },
    env,
  );
  if (response.status === 204) return toText({ deleted: true });
  if (response.status === 202) return toText({ dispatched: true });
  return toText(await response.json(), !response.ok);
};

const UPDATE_NOTE =
  "指定しなかった項目は既定値に戻るため、一覧ツールで現在の値を取得してから全項目を指定してください。";

export const registerPortfolioTools = (server: McpServer, env: Bindings) => {
  const slug = z.string().describe("作品のslug。portfolio_list_worksで取得できます。");
  const timelineId = z
    .number()
    .int()
    .describe("タイムラインの項目ID。portfolio_list_timelineで取得できます。");
  const articleId = z.number().int().describe("記事のID。portfolio_list_articlesで取得できます。");
  const slideId = z.number().int().describe("スライドのID。portfolio_list_slidesで取得できます。");

  server.registerTool(
    "portfolio_list_works",
    {
      title: "ポートフォリオの作品一覧を取得",
      description:
        "newt239.devに掲載している作品を本文・画像を含めてすべて取得します。imagesのsrcはportfolio_list_imagesで確認できる画像名です。",
      annotations: { readOnlyHint: true },
    },
    async () => toText(await listWorks(env.DB)),
  );

  server.registerTool(
    "portfolio_create_work",
    {
      title: "ポートフォリオに作品を追加",
      description:
        "作品を追加します。imagesのsrcには事前にportfolio_upload_imageでアップロードした画像名を指定します。periodはYYYY[.MM]、YYYY[.MM] -、YYYY[.MM] - YYYY[.MM]のいずれかです。bodyはMarkdownで、本文中の画像は/images/画像名で参照します。サイトへの反映にはportfolio_deploy_siteが必要です。",
      inputSchema: workCreateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (input) => callAdmin(worksRoute, env, "/", { method: "POST", json: input }),
  );

  server.registerTool(
    "portfolio_update_work",
    {
      title: "ポートフォリオの作品を更新",
      description: `指定したslugの作品を更新します（slug自体は変更できません）。${UPDATE_NOTE}`,
      inputSchema: { slug, ...workInputSchema.shape },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ slug, ...input }) =>
      callAdmin(worksRoute, env, `/${encodeURIComponent(slug)}`, { method: "PUT", json: input }),
  );

  server.registerTool(
    "portfolio_delete_work",
    {
      title: "ポートフォリオの作品を削除",
      description: "指定したslugの作品を削除します。削除した作品は元に戻せません。",
      inputSchema: { slug },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ slug }) =>
      callAdmin(worksRoute, env, `/${encodeURIComponent(slug)}`, { method: "DELETE" }),
  );

  server.registerTool(
    "portfolio_list_timeline",
    {
      title: "ポートフォリオのタイムラインを取得",
      description: "newt239.devの経歴タイムラインの項目を新しい順にすべて取得します。",
      annotations: { readOnlyHint: true },
    },
    async () => toText(await listTimeline(env.DB)),
  );

  server.registerTool(
    "portfolio_create_timeline_item",
    {
      title: "ポートフォリオのタイムラインに項目を追加",
      description:
        "タイムラインに項目を追加します。startとendはYYYY-MMで、継続中はend=present、単発はend=nullにします。サイトへの反映にはportfolio_deploy_siteが必要です。",
      inputSchema: timelineInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (input) => callAdmin(timelineRoute, env, "/", { method: "POST", json: input }),
  );

  server.registerTool(
    "portfolio_update_timeline_item",
    {
      title: "ポートフォリオのタイムラインの項目を更新",
      description: `指定したIDのタイムラインの項目を更新します。${UPDATE_NOTE}`,
      inputSchema: { id: timelineId, ...timelineInputSchema.shape },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id, ...input }) =>
      callAdmin(timelineRoute, env, `/${id}`, { method: "PUT", json: input }),
  );

  server.registerTool(
    "portfolio_delete_timeline_item",
    {
      title: "ポートフォリオのタイムラインの項目を削除",
      description: "指定したIDのタイムラインの項目を削除します。削除した項目は元に戻せません。",
      inputSchema: { id: timelineId },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ id }) => callAdmin(timelineRoute, env, `/${id}`, { method: "DELETE" }),
  );

  server.registerTool(
    "portfolio_list_articles",
    {
      title: "ポートフォリオの記事一覧を取得",
      description:
        "newt239.devに掲載している外部記事（ブログ・Zennなど）を公開日の新しい順にすべて取得します。tagsは管理用で、サイトには表示されません。",
      annotations: { readOnlyHint: true },
    },
    async () => toText(await listArticles(env.DB)),
  );

  server.registerTool(
    "portfolio_create_article",
    {
      title: "ポートフォリオに記事を追加",
      description:
        "外部記事を追加します。dateはYYYY-MM-DDの公開日で、同じURLの記事は登録できません。サイトへの反映にはportfolio_deploy_siteが必要です。",
      inputSchema: articleInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (input) => callAdmin(articlesRoute, env, "/", { method: "POST", json: input }),
  );

  server.registerTool(
    "portfolio_update_article",
    {
      title: "ポートフォリオの記事を更新",
      description: `指定したIDの記事を更新します。${UPDATE_NOTE}`,
      inputSchema: { id: articleId, ...articleInputSchema.shape },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id, ...input }) =>
      callAdmin(articlesRoute, env, `/${id}`, { method: "PUT", json: input }),
  );

  server.registerTool(
    "portfolio_delete_article",
    {
      title: "ポートフォリオの記事を削除",
      description: "指定したIDの記事を削除します。削除した記事は元に戻せません。",
      inputSchema: { id: articleId },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ id }) => callAdmin(articlesRoute, env, `/${id}`, { method: "DELETE" }),
  );

  server.registerTool(
    "portfolio_list_slides",
    {
      title: "ポートフォリオのスライド一覧を取得",
      description:
        "登壇したスライドを登壇日の新しい順にすべて取得します。イベント名・カバー画像・タグを含みます。",
      annotations: { readOnlyHint: true },
    },
    async () => toText(await listSlides(env.DB)),
  );

  server.registerTool(
    "portfolio_create_slide",
    {
      title: "ポートフォリオにスライドを追加",
      description:
        "スライドを追加します。dateはYYYY-MM-DDの登壇日、coverImageはカバー画像のURLです（Docswellならmedia:thumbnailのURL、アップロードした画像なら https://api.newt239.dev/images/画像名）。同じURLのスライドは登録できません。",
      inputSchema: slideInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async (input) => callAdmin(slidesRoute, env, "/", { method: "POST", json: input }),
  );

  server.registerTool(
    "portfolio_update_slide",
    {
      title: "ポートフォリオのスライドを更新",
      description: `指定したIDのスライドを更新します。${UPDATE_NOTE}`,
      inputSchema: { id: slideId, ...slideInputSchema.shape },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id, ...input }) =>
      callAdmin(slidesRoute, env, `/${id}`, { method: "PUT", json: input }),
  );

  server.registerTool(
    "portfolio_delete_slide",
    {
      title: "ポートフォリオのスライドを削除",
      description: "指定したIDのスライドを削除します。削除したスライドは元に戻せません。",
      inputSchema: { id: slideId },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ id }) => callAdmin(slidesRoute, env, `/${id}`, { method: "DELETE" }),
  );

  server.registerTool(
    "portfolio_list_images",
    {
      title: "ポートフォリオの画像一覧を取得",
      description:
        "作品で使う画像を新しい順にすべて取得します。画像は https://api.newt239.dev/images/画像名 で配信されます。",
      annotations: { readOnlyHint: true },
    },
    async () => callAdmin(imagesRoute, env, "/"),
  );

  server.registerTool(
    "portfolio_upload_image",
    {
      title: "ポートフォリオに画像をアップロード",
      description:
        "作品で使う画像をアップロードします。同名の画像は上書きできないため、差し替えるときは別名でアップロードしてください。WebP / PNG / JPEG / AVIF / GIFの10MB以下に対応しています。",
      inputSchema: {
        name: z
          .string()
          .describe(
            "保存する画像名。英小文字・数字・-・_と画像の拡張子（例: ginga-ui-eyecatch.webp）",
          ),
        contentType: z
          .enum(["image/webp", "image/png", "image/jpeg", "image/avif", "image/gif"])
          .describe("画像のMIMEタイプ"),
        data: z.base64().describe("画像のバイナリをBase64エンコードした文字列"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ name, contentType, data }) => {
      const form = new FormData();
      form.append("name", name);
      form.append(
        "file",
        new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name, {
          type: contentType,
        }),
      );
      return callAdmin(imagesRoute, env, "/", { method: "POST", body: form });
    },
  );

  server.registerTool(
    "portfolio_delete_image",
    {
      title: "ポートフォリオの画像を削除",
      description:
        "指定した画像を削除します。作品の画像や本文から参照している画像は削除できません。削除した画像は元に戻せません。",
      inputSchema: {
        name: z.string().describe("画像名。portfolio_list_imagesで取得できます。"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ name }) =>
      callAdmin(imagesRoute, env, `/${encodeURIComponent(name)}`, { method: "DELETE" }),
  );

  server.registerTool(
    "portfolio_list_deploys",
    {
      title: "newt239.devのデプロイ履歴を取得",
      description: "newt239.devのデプロイワークフローの直近5件の実行状況を取得します。",
      annotations: { readOnlyHint: true },
    },
    async () => callAdmin(deployRoute, env, "/"),
  );

  server.registerTool(
    "portfolio_deploy_site",
    {
      title: "newt239.devをデプロイ",
      description:
        "newt239.devのデプロイワークフローを起動し、作品・タイムライン・記事の変更をサイトに反映します。進行状況はportfolio_list_deploysで確認できます。",
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async () => callAdmin(deployRoute, env, "/", { method: "POST" }),
  );
};
