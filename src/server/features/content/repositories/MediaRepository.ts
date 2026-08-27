import { eq } from "drizzle-orm";
import { db } from "@/db";
import { articleMedia } from "@/db/schema";

type MediaRow = typeof articleMedia.$inferSelect;

async function insert(row: typeof articleMedia.$inferInsert) {
  await db.insert(articleMedia).values(row);
}

async function getById(id: string): Promise<MediaRow | null> {
  const rows = await db
    .select()
    .from(articleMedia)
    .where(eq(articleMedia.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export const MediaRepository = { insert, getById };
