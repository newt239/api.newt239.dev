import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";

import {
  deleteWork,
  findWork,
  insertWork,
  updateWork,
  workCreateSchema,
  workInputSchema,
  workSchema,
} from "~/libs/works";

import type { WorkInput } from "~/libs/works";
import type { AdminEnv } from "~/types/bindings";

const messageSchema = z.object({ message: z.string() });
const slugParams = z.object({ slug: z.string() });

const createWorkRoute = createRoute({
  method: "post",
  path: "/",
  request: { body: { content: { "application/json": { schema: workCreateSchema } } } },
  responses: {
    201: { content: { "application/json": { schema: workSchema } }, description: "作成した作品" },
    400: {
      content: { "application/json": { schema: messageSchema } },
      description: "画像が存在しない",
    },
    409: { content: { "application/json": { schema: messageSchema } }, description: "slug が重複" },
  },
  tags: ["Admin"],
  summary: "作品を作成",
});

const updateWorkRoute = createRoute({
  method: "put",
  path: "/{slug}",
  request: {
    params: slugParams,
    body: { content: { "application/json": { schema: workInputSchema } } },
  },
  responses: {
    200: { content: { "application/json": { schema: workSchema } }, description: "更新した作品" },
    400: {
      content: { "application/json": { schema: messageSchema } },
      description: "画像が存在しない",
    },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "作品が存在しない",
    },
  },
  tags: ["Admin"],
  summary: "作品を更新",
});

const deleteWorkRoute = createRoute({
  method: "delete",
  path: "/{slug}",
  request: { params: slugParams },
  responses: {
    204: { description: "削除した" },
    404: {
      content: { "application/json": { schema: messageSchema } },
      description: "作品が存在しない",
    },
  },
  tags: ["Admin"],
  summary: "作品を削除",
});

const findMissingImages = async (bucket: R2Bucket, input: WorkInput) => {
  const heads = await Promise.all(input.images.map(({ src }) => bucket.head(src)));
  return input.images.filter((_, index) => heads[index] === null).map(({ src }) => src);
};

const app = new OpenAPIHono<AdminEnv>()
  .openapi(createWorkRoute, async (c) => {
    const { slug, ...input } = c.req.valid("json");
    if (await findWork(c.env.DB, slug)) {
      return c.json({ message: `slug「${slug}」の作品はすでに存在します` }, 409);
    }
    const missing = await findMissingImages(c.env.IMAGES, input);
    if (missing.length > 0) {
      return c.json({ message: `画像が見つかりません: ${missing.join(", ")}` }, 400);
    }
    await insertWork(c.env.DB, slug, input);
    return c.json((await findWork(c.env.DB, slug))!, 201);
  })
  .openapi(updateWorkRoute, async (c) => {
    const { slug } = c.req.valid("param");
    const input = c.req.valid("json");
    const missing = await findMissingImages(c.env.IMAGES, input);
    if (missing.length > 0) {
      return c.json({ message: `画像が見つかりません: ${missing.join(", ")}` }, 400);
    }
    if (!(await updateWork(c.env.DB, slug, input))) {
      return c.json({ message: "作品が見つかりません" }, 404);
    }
    return c.json((await findWork(c.env.DB, slug))!, 200);
  })
  .openapi(deleteWorkRoute, async (c) => {
    if (!(await deleteWork(c.env.DB, c.req.valid("param").slug))) {
      return c.json({ message: "作品が見つかりません" }, 404);
    }
    return c.body(null, 204);
  });

export default app;
