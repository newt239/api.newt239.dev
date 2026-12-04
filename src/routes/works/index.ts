import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { findWork, listWorks, workSchema } from "~/libs/works";

import type { Bindings } from "~/types/bindings";

const listRoute = createRoute({
  method: "get",
  path: "/",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(workSchema) } },
      description: "作品一覧",
    },
  },
  tags: ["Works"],
  summary: "作品一覧を取得",
});

const detailRoute = createRoute({
  method: "get",
  path: "/{slug}",
  request: { params: z.object({ slug: z.string() }) },
  responses: {
    200: { content: { "application/json": { schema: workSchema } }, description: "作品" },
    404: { description: "作品が存在しない" },
  },
  tags: ["Works"],
  summary: "作品を取得",
});

const app = new OpenAPIHono<{ Bindings: Bindings }>()
  .openapi(listRoute, async (c) => c.json(await listWorks(c.env.DB), 200))
  .openapi(detailRoute, async (c) => {
    const work = await findWork(c.env.DB, c.req.valid("param").slug);
    if (!work) return c.json({ message: "作品が見つかりません" }, 404);
    return c.json(work, 200);
  });

export default app;
