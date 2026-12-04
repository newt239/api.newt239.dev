import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { articleSchema, listArticles } from "~/libs/articles";

import type { Bindings } from "~/types/bindings";

const route = createRoute({
  method: "get",
  path: "/",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(articleSchema) } },
      description: "記事一覧",
    },
  },
  tags: ["Articles"],
  summary: "記事一覧を取得",
});

const app = new OpenAPIHono<{ Bindings: Bindings }>().openapi(route, async (c) =>
  c.json(await listArticles(c.env.DB), 200),
);

export default app;
