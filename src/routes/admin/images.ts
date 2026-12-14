import { Hono } from "hono";

import { findSlidesUsingImage } from "~/libs/slides";
import { findWorksUsingImage } from "~/libs/works";

import type { AdminEnv } from "~/types/bindings";

const IMAGE_NAME = /^[a-z0-9][a-z0-9_-]*\.(?:webp|png|jpe?g|avif|gif)$/;
const ALLOWED_TYPES = new Set(["image/webp", "image/png", "image/jpeg", "image/avif", "image/gif"]);
const MAX_BYTES = 10 * 1024 * 1024;

const app = new Hono<AdminEnv>();

app.get("/", async (c) => {
  const images: { name: string; size: number; uploadedAt: string }[] = [];
  let cursor: string | undefined;
  do {
    const listed = await c.env.IMAGES.list({ cursor });
    images.push(
      ...listed.objects.map((object) => ({
        name: object.key,
        size: object.size,
        uploadedAt: object.uploaded.toISOString(),
      })),
    );
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return c.json(images.toSorted((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)));
});

app.post("/", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ message: "file を指定してください" }, 400);
  const nameField = form.get("name");
  const name = (typeof nameField === "string" && nameField ? nameField : file.name).toLowerCase();
  if (!IMAGE_NAME.test(name)) {
    return c.json(
      { message: "ファイル名は英小文字・数字・-・_ と画像の拡張子にしてください" },
      400,
    );
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return c.json({ message: "WebP / PNG / JPEG / AVIF / GIF のみアップロードできます" }, 400);
  }
  if (file.size > MAX_BYTES) return c.json({ message: "10MB 以下の画像にしてください" }, 400);
  if (await c.env.IMAGES.head(name)) {
    return c.json({ message: `${name} はすでに存在します` }, 409);
  }
  await c.env.IMAGES.put(name, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
  });
  return c.json({ name, size: file.size, uploadedAt: new Date().toISOString() }, 201);
});

app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  const usedBy = await findWorksUsingImage(c.env.DB, name);
  if (usedBy.length > 0) {
    return c.json(
      { message: `次の作品で使われているため削除できません: ${usedBy.join(", ")}` },
      409,
    );
  }
  const usedBySlides = await findSlidesUsingImage(c.env.DB, name);
  if (usedBySlides.length > 0) {
    return c.json(
      { message: `次のスライドで使われているため削除できません: ${usedBySlides.join(", ")}` },
      409,
    );
  }
  if (!(await c.env.IMAGES.head(name))) return c.json({ message: "画像が見つかりません" }, 404);
  await c.env.IMAGES.delete(name);
  return c.body(null, 204);
});

export default app;
