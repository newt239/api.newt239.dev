import { z } from "@hono/zod-openapi";

export const articleInputSchema = z
  .object({
    title: z.string().min(1).openapi({ example: "2025年のふりかえり" }),
    url: z
      .string()
      .url()
      .openapi({ example: "https://newt239.hatenablog.com/entry/2025/12/31/223530" }),
    date: z.iso.date().openapi({ example: "2025-12-31" }),
    tags: z
      .array(z.string().trim().min(1).max(30))
      .max(20)
      .default([])
      .transform((tags) => [...new Set(tags)])
      .openapi({ example: ["ふりかえり"] }),
  })
  .openapi("ArticleInput");

export const articleSchema = z
  .object({
    id: z.number().int(),
    title: z.string(),
    url: z.string(),
    date: z.string(),
    tags: z.array(z.string()),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi("Article");

type ArticleInput = z.infer<typeof articleInputSchema>;
type Article = z.infer<typeof articleSchema>;

type ArticleRow = {
  id: number;
  title: string;
  url: string;
  published_on: string;
  tags: string;
  created_at: string;
  updated_at: string;
};

const toArticle = (row: ArticleRow): Article => ({
  id: row.id,
  title: row.title,
  url: row.url,
  date: row.published_on,
  tags: JSON.parse(row.tags),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const listArticles = async (db: D1Database) => {
  const { results } = await db
    .prepare("SELECT * FROM articles ORDER BY published_on DESC, id DESC")
    .all<ArticleRow>();
  return results.map(toArticle);
};

export const findArticleIdByUrl = async (db: D1Database, url: string) =>
  (await db.prepare("SELECT id FROM articles WHERE url = ?").bind(url).first<{ id: number }>())
    ?.id ?? null;

export const insertArticle = async (db: D1Database, input: ArticleInput) => {
  const row = await db
    .prepare(
      "INSERT INTO articles (title, url, published_on, tags) VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(input.title, input.url, input.date, JSON.stringify(input.tags))
    .first<ArticleRow>();
  return toArticle(row!);
};

export const updateArticle = async (db: D1Database, id: number, input: ArticleInput) => {
  const row = await db
    .prepare(
      "UPDATE articles SET title = ?, url = ?, published_on = ?, tags = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *",
    )
    .bind(input.title, input.url, input.date, JSON.stringify(input.tags), id)
    .first<ArticleRow>();
  return row ? toArticle(row) : null;
};

export const deleteArticle = async (db: D1Database, id: number) => {
  const { meta } = await db.prepare("DELETE FROM articles WHERE id = ?").bind(id).run();
  return meta.changes > 0;
};
