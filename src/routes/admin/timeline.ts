import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import {
  deleteTimelineItem,
  insertTimelineItem,
  timelineInputSchema,
  timelineItemSchema,
  updateTimelineItem,
} from "~/libs/timeline";

import type { AdminEnv } from "~/types/bindings";

const messageSchema = z.object({ message: z.string() });
const idParams = z.object({ id: z.coerce.number().int() });
const body = { content: { "application/json": { schema: timelineInputSchema } } };

const createItemRoute = createRoute({
  method: "post",
  path: "/",
  request: { body },
  responses: {
    201: {
      content: { "application/json": { schema: timelineItemSchema } },
      description: "作成した項目",
    },
  },
  tags: ["Admin"],
  summary: "タイムラインの項目を作成",
});

const updateItemRoute = createRoute({
  method: "put",
  path: "/{id}",
  request: { params: idParams, body },
  responses: {
    200: {
      content: { "application/json": { schema: timelineItemSchema } },
      description: "更新した項目",
    },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "項目が存在しない",
    },
  },
  tags: ["Admin"],
  summary: "タイムラインの項目を更新",
});

const deleteItemRoute = createRoute({
  method: "delete",
  path: "/{id}",
  request: { params: idParams },
  responses: {
    204: { description: "削除した" },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "項目が存在しない",
    },
  },
  tags: ["Admin"],
  summary: "タイムラインの項目を削除",
});

const app = new OpenAPIHono<AdminEnv>()
  .openapi(createItemRoute, async (c) =>
    c.json(await insertTimelineItem(c.env.DB, c.req.valid("json")), 201),
  )
  .openapi(updateItemRoute, async (c) => {
    const item = await updateTimelineItem(c.env.DB, c.req.valid("param").id, c.req.valid("json"));
    if (!item) return c.json({ message: "項目が見つかりません" }, 404);
    return c.json(item, 200);
  })
  .openapi(deleteItemRoute, async (c) => {
    if (!(await deleteTimelineItem(c.env.DB, c.req.valid("param").id))) {
      return c.json({ message: "項目が見つかりません" }, 404);
    }
    return c.body(null, 204);
  });

export default app;
