import { Hono } from "hono";

import type { Bindings } from "~/types/bindings";

const app = new Hono<{ Bindings: Bindings }>();

app.get("/:name", async (c) => {
  const object = await c.env.IMAGES.get(c.req.param("name"));
  if (!object) return c.json({ message: "画像が見つかりません" }, 404);
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("ETag", object.httpEtag);
  // 同名での上書きを許さないため、内容は URL ごとに不変
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
});

export default app;
