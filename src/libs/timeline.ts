import { z } from "@hono/zod-openapi";

const YEAR_MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;

export const timelineInputSchema = z
  .object({
    start: z.string().regex(YEAR_MONTH).openapi({ example: "2024-07" }),
    end: z
      .union([z.string().regex(YEAR_MONTH), z.literal("present")])
      .nullable()
      .default(null)
      .openapi({ example: "present", description: "YYYY-MM、継続中は present、単発は null" }),
    title: z.string().min(1).openapi({ example: "CA Tech lounge 会員 (Webフロントエンド)" }),
    src: z.string().url().nullable().default(null),
  })
  .refine((item) => item.end === null || item.end === "present" || item.start <= item.end, {
    message: "終了年月は開始年月以降にしてください",
    path: ["end"],
  })
  .openapi("TimelineItemInput");

export const timelineItemSchema = z
  .object({
    id: z.number().int(),
    start: z.string(),
    end: z.string().nullable(),
    title: z.string(),
    src: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi("TimelineItem");

type TimelineInput = z.infer<typeof timelineInputSchema>;
type TimelineItem = z.infer<typeof timelineItemSchema>;

type TimelineRow = {
  id: number;
  start: string;
  end: string | null;
  title: string;
  src: string | null;
  created_at: string;
  updated_at: string;
};

const toItem = (row: TimelineRow): TimelineItem => ({
  id: row.id,
  start: row.start,
  end: row.end,
  title: row.title,
  src: row.src,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const listTimeline = async (db: D1Database) => {
  const { results } = await db
    .prepare("SELECT * FROM timeline_items ORDER BY start DESC, id DESC")
    .all<TimelineRow>();
  return results.map(toItem);
};

export const insertTimelineItem = async (db: D1Database, input: TimelineInput) => {
  const row = await db
    .prepare("INSERT INTO timeline_items (start, end, title, src) VALUES (?, ?, ?, ?) RETURNING *")
    .bind(input.start, input.end, input.title, input.src)
    .first<TimelineRow>();
  return toItem(row!);
};

export const updateTimelineItem = async (db: D1Database, id: number, input: TimelineInput) => {
  const row = await db
    .prepare(
      "UPDATE timeline_items SET start = ?, end = ?, title = ?, src = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *",
    )
    .bind(input.start, input.end, input.title, input.src, id)
    .first<TimelineRow>();
  return row ? toItem(row) : null;
};

export const deleteTimelineItem = async (db: D1Database, id: number) => {
  const { meta } = await db.prepare("DELETE FROM timeline_items WHERE id = ?").bind(id).run();
  return meta.changes > 0;
};
