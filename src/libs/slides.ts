import { z } from "@hono/zod-openapi";

export const slideInputSchema = z
  .object({
    title: z.string().min(1).openapi({ example: "WCAG 3の現在地" }),
    url: z
      .string()
      .url()
      .openapi({ example: "https://www.docswell.com/s/newt239/53JXY8-wcag3-2026" }),
    eventName: z.string().min(1).openapi({ example: "フロントエンドカンファレンス東京2026" }),
    eventUrl: z
      .string()
      .url()
      .nullable()
      .default(null)
      .openapi({ example: "https://tokyo.fec.or.jp/2026/" }),
    date: z.iso.date().openapi({ example: "2026-12-05", description: "登壇日" }),
    coverImage: z
      .string()
      .url()
      .openapi({ example: "https://bcdn.docswell.com/page/GE5Z2V5574.jpg?width=640" }),
    tags: z
      .array(z.string().trim().min(1).max(30))
      .max(20)
      .default([])
      .transform((tags) => [...new Set(tags)])
      .openapi({ example: ["アクセシビリティ"] }),
  })
  .openapi("SlideInput");

export const slideSchema = z
  .object({
    id: z.number().int(),
    title: z.string(),
    url: z.string(),
    eventName: z.string(),
    eventUrl: z.string().nullable(),
    date: z.string(),
    coverImage: z.string(),
    tags: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi("Slide");

type SlideInput = z.infer<typeof slideInputSchema>;
type Slide = z.infer<typeof slideSchema>;

type SlideRow = {
  id: number;
  title: string;
  url: string;
  event_name: string;
  event_url: string | null;
  presented_on: string;
  cover_image: string;
  tags: string;
  created_at: string;
  updated_at: string;
};

const toSlide = (row: SlideRow): Slide => ({
  id: row.id,
  title: row.title,
  url: row.url,
  eventName: row.event_name,
  eventUrl: row.event_url,
  date: row.presented_on,
  coverImage: row.cover_image,
  tags: JSON.parse(row.tags),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const bindInput = (input: SlideInput) => [
  input.title,
  input.url,
  input.eventName,
  input.eventUrl,
  input.date,
  input.coverImage,
  JSON.stringify(input.tags),
];

export const listSlides = async (db: D1Database) => {
  const { results } = await db
    .prepare("SELECT * FROM slides ORDER BY presented_on DESC, id DESC")
    .all<SlideRow>();
  return results.map(toSlide);
};

export const findSlideIdByUrl = async (db: D1Database, url: string) =>
  (await db.prepare("SELECT id FROM slides WHERE url = ?").bind(url).first<{ id: number }>())?.id ??
  null;

export const findSlidesUsingImage = async (db: D1Database, name: string) => {
  const { results } = await db
    .prepare("SELECT title FROM slides WHERE cover_image LIKE ?")
    .bind(`%/images/${name}`)
    .all<{ title: string }>();
  return results.map(({ title }) => title);
};

export const insertSlide = async (db: D1Database, input: SlideInput) => {
  const row = await db
    .prepare(
      "INSERT INTO slides (title, url, event_name, event_url, presented_on, cover_image, tags) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(...bindInput(input))
    .first<SlideRow>();
  return toSlide(row!);
};

export const updateSlide = async (db: D1Database, id: number, input: SlideInput) => {
  const row = await db
    .prepare(
      "UPDATE slides SET title = ?, url = ?, event_name = ?, event_url = ?, presented_on = ?, cover_image = ?, tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *",
    )
    .bind(...bindInput(input), id)
    .first<SlideRow>();
  return row ? toSlide(row) : null;
};

export const deleteSlide = async (db: D1Database, id: number) => {
  const { meta } = await db.prepare("DELETE FROM slides WHERE id = ?").bind(id).run();
  return meta.changes > 0;
};
