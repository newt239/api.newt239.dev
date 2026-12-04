import { z } from "@hono/zod-openapi";

const MONTH = String.raw`(?:0[1-9]|1[0-2])`;
const PERIOD_POINT = String.raw`\d{4}(?:\.${MONTH})?`;

const workImageSchema = z.object({
  src: z.string().min(1).openapi({ example: "ginga-ui-eyecatch.webp" }),
  alt: z.string().min(1).openapi({ example: "GingaUI のロゴを置いたバナー" }),
});

export const workInputSchema = z
  .object({
    title: z.string().min(1).openapi({ example: "GingaUI" }),
    description: z.string().min(1).nullable().default(null),
    period: z
      .string()
      .regex(new RegExp(`^${PERIOD_POINT}(?: -(?: ${PERIOD_POINT})?)?$`))
      .openapi({
        example: "2024.08 -",
        description: "YYYY[.MM] / YYYY[.MM] - / YYYY[.MM] - YYYY[.MM]",
      }),
    tech: z
      .array(z.string().min(1))
      .default([])
      .openapi({ example: ["React", "Vite"] }),
    github: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/)
      .nullable()
      .default(null)
      .openapi({ example: "newt239/ginga-ui" }),
    url: z.string().url().nullable().default(null),
    order: z.number().int().nullable().default(null),
    images: z.array(workImageSchema).min(1),
    body: z.string().default(""),
  })
  .openapi("WorkInput");

export const workCreateSchema = workInputSchema
  .extend({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .openapi({ example: "ginga-ui" }),
  })
  .openapi("WorkCreate");

export const workSchema = workCreateSchema
  .extend({ createdAt: z.string(), updatedAt: z.string() })
  .openapi("Work");

export type Work = z.infer<typeof workSchema>;
export type WorkInput = z.infer<typeof workInputSchema>;

type WorkRow = {
  slug: string;
  title: string;
  description: string | null;
  period: string;
  tech: string;
  github: string | null;
  url: string | null;
  sort_order: number | null;
  images: string;
  body: string;
  created_at: string;
  updated_at: string;
};

const toWork = (row: WorkRow): Work => ({
  slug: row.slug,
  title: row.title,
  description: row.description,
  period: row.period,
  tech: JSON.parse(row.tech),
  github: row.github,
  url: row.url,
  order: row.sort_order,
  images: JSON.parse(row.images),
  body: row.body,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const listWorks = async (db: D1Database) => {
  const { results } = await db
    .prepare("SELECT * FROM works ORDER BY period DESC, slug ASC")
    .all<WorkRow>();
  return results.map(toWork);
};

export const findWork = async (db: D1Database, slug: string) => {
  const row = await db.prepare("SELECT * FROM works WHERE slug = ?").bind(slug).first<WorkRow>();
  return row ? toWork(row) : null;
};

const toColumns = (input: WorkInput) => [
  input.title,
  input.description,
  input.period,
  JSON.stringify(input.tech),
  input.github,
  input.url,
  input.order,
  JSON.stringify(input.images),
  input.body,
];

export const insertWork = async (db: D1Database, slug: string, input: WorkInput) => {
  await db
    .prepare(
      "INSERT INTO works (slug, title, description, period, tech, github, url, sort_order, images, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(slug, ...toColumns(input))
    .run();
};

export const updateWork = async (db: D1Database, slug: string, input: WorkInput) => {
  const { meta } = await db
    .prepare(
      "UPDATE works SET title = ?, description = ?, period = ?, tech = ?, github = ?, url = ?, sort_order = ?, images = ?, body = ?, updated_at = CURRENT_TIMESTAMP WHERE slug = ?",
    )
    .bind(...toColumns(input), slug)
    .run();
  return meta.changes > 0;
};

export const deleteWork = async (db: D1Database, slug: string) => {
  const { meta } = await db.prepare("DELETE FROM works WHERE slug = ?").bind(slug).run();
  return meta.changes > 0;
};

export const findWorksUsingImage = async (db: D1Database, name: string) => {
  const { results } = await db
    .prepare(
      "SELECT slug FROM works WHERE EXISTS (SELECT 1 FROM json_each(works.images) WHERE json_extract(json_each.value, '$.src') = ?) OR instr(body, ?) > 0",
    )
    .bind(name, `/images/${name}`)
    .all<{ slug: string }>();
  return results.map(({ slug }) => slug);
};
