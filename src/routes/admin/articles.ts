import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import {
  articleInputSchema,
  articleSchema,
  deleteArticle,
  findArticleIdByUrl,
  insertArticle,
  updateArticle,
} from "~/libs/articles";

import type { AdminEnv } from "~/types/bindings";

const messageSchema = z.object({ message: z.string() });
const idParams = z.object({ id: z.coerce.number().int() });
const body = { content: { "application/json": { schema: articleInputSchema } } };
const duplicated = {
  content: { "application/json": { schema: messageSchema } },
  description: "URL が重複",
};

const createArticleRoute = createRoute({
  method: "post",
  path: "/",
  request: { body },
  responses: {
    201: {
      content: { "application/json": { schema: articleSchema } },
      description: "作成した記事",
    },
    409: duplicated,
  },
  tags: ["Admin"],
  summary: "記事を作成",
});

const updateArticleRoute = createRoute({
  method: "put",
  path: "/{id}",
  request: { params: idParams, body },
  responses: {
    200: {
      content: { "application/json": { schema: articleSchema } },
      description: "更新した記事",
    },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "記事が存在しない",
    },
    409: duplicated,
  },
  tags: ["Admin"],
  summary: "記事を更新",
});

const deleteArticleRoute = createRoute({
  method: "delete",
  path: "/{id}",
  request: { params: idParams },
  responses: {
    204: { description: "削除した" },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "記事が存在しない",
    },
  },
  tags: ["Admin"],
  summary: "記事を削除",
});

const duplicatedMessage = (url: string) => ({ message: `${url} はすでに登録されています` });

const app = new OpenAPIHono<AdminEnv>()
  .openapi(createArticleRoute, async (c) => {
    const input = c.req.valid("json");
    if ((await findArticleIdByUrl(c.env.DB, input.url)) !== null) {
      return c.json(duplicatedMessage(input.url), 409);
    }
    return c.json(await insertArticle(c.env.DB, input), 201);
  })
  .openapi(updateArticleRoute, async (c) => {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const existingId = await findArticleIdByUrl(c.env.DB, input.url);
    if (existingId !== null && existingId !== id) {
      return c.json(duplicatedMessage(input.url), 409);
    }
    const article = await updateArticle(c.env.DB, id, input);
    if (!article) return c.json({ message: "記事が見つかりません" }, 404);
    return c.json(article, 200);
  })
  .openapi(deleteArticleRoute, async (c) => {
    if (!(await deleteArticle(c.env.DB, c.req.valid("param").id))) {
      return c.json({ message: "記事が見つかりません" }, 404);
    }
    return c.body(null, 204);
  });

export default app;
