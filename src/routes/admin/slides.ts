import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import {
  slideInputSchema,
  slideSchema,
  deleteSlide,
  findSlideIdByUrl,
  insertSlide,
  updateSlide,
} from "~/libs/slides";

import type { AdminEnv } from "~/types/bindings";

const messageSchema = z.object({ message: z.string() });
const idParams = z.object({ id: z.coerce.number().int() });
const body = { content: { "application/json": { schema: slideInputSchema } } };
const duplicated = {
  content: { "application/json": { schema: messageSchema } },
  description: "URL が重複",
};

const createSlideRoute = createRoute({
  method: "post",
  path: "/",
  request: { body },
  responses: {
    201: {
      content: { "application/json": { schema: slideSchema } },
      description: "作成したスライド",
    },
    409: duplicated,
  },
  tags: ["Admin"],
  summary: "スライドを作成",
});

const updateSlideRoute = createRoute({
  method: "put",
  path: "/{id}",
  request: { params: idParams, body },
  responses: {
    200: {
      content: { "application/json": { schema: slideSchema } },
      description: "更新したスライド",
    },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "スライドが存在しない",
    },
    409: duplicated,
  },
  tags: ["Admin"],
  summary: "スライドを更新",
});

const deleteSlideRoute = createRoute({
  method: "delete",
  path: "/{id}",
  request: { params: idParams },
  responses: {
    204: { description: "削除した" },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "スライドが存在しない",
    },
  },
  tags: ["Admin"],
  summary: "スライドを削除",
});

const duplicatedMessage = (url: string) => ({ message: `${url} はすでに登録されています` });

const app = new OpenAPIHono<AdminEnv>()
  .openapi(createSlideRoute, async (c) => {
    const input = c.req.valid("json");
    if ((await findSlideIdByUrl(c.env.DB, input.url)) !== null) {
      return c.json(duplicatedMessage(input.url), 409);
    }
    return c.json(await insertSlide(c.env.DB, input), 201);
  })
  .openapi(updateSlideRoute, async (c) => {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const existingId = await findSlideIdByUrl(c.env.DB, input.url);
    if (existingId !== null && existingId !== id) {
      return c.json(duplicatedMessage(input.url), 409);
    }
    const slide = await updateSlide(c.env.DB, id, input);
    if (!slide) return c.json({ message: "スライドが見つかりません" }, 404);
    return c.json(slide, 200);
  })
  .openapi(deleteSlideRoute, async (c) => {
    if (!(await deleteSlide(c.env.DB, c.req.valid("param").id))) {
      return c.json({ message: "スライドが見つかりません" }, 404);
    }
    return c.body(null, 204);
  });

export default app;
