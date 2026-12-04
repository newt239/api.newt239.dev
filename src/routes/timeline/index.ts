import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { listTimeline, timelineItemSchema } from "~/libs/timeline";

import type { Bindings } from "~/types/bindings";

const route = createRoute({
  method: "get",
  path: "/",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(timelineItemSchema) } },
      description: "経歴のタイムライン",
    },
  },
  tags: ["Timeline"],
  summary: "タイムラインを取得",
});

const app = new OpenAPIHono<{ Bindings: Bindings }>().openapi(route, async (c) =>
  c.json(await listTimeline(c.env.DB), 200),
);

export default app;
