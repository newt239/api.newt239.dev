import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import { slideSchema, listSlides } from "~/libs/slides";

import type { Bindings } from "~/types/bindings";

const route = createRoute({
  method: "get",
  path: "/",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(slideSchema) } },
      description: "スライド一覧",
    },
  },
  tags: ["Slides"],
  summary: "スライド一覧を取得",
});

const app = new OpenAPIHono<{ Bindings: Bindings }>().openapi(route, async (c) =>
  c.json(await listSlides(c.env.DB), 200),
);

export default app;
