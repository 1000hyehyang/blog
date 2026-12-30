import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { FilePostSummary } from "@/lib/content/post-file";
import { database } from "./db";

type Counts = Pick<FilePostSummary, "id" | "commentsCount" | "reactionsCount">;

async function fetchCounts(ids: string[]) {
  "use cache: remote";
  cacheLife({ stale: 30, revalidate: 120, expire: 600 });
  for (const id of ids) cacheTag(`discussion:${id}`);
  const result = await database().query<Counts>(
    `
    SELECT id,
      (SELECT count(*)::int FROM post_comments WHERE post_id=id_list.id AND deleted_at IS NULL) AS "commentsCount",
      (SELECT count(*)::int FROM post_likes WHERE post_id=id_list.id) AS "reactionsCount"
    FROM unnest($1::text[]) AS id_list(id)`,
    [ids],
  );
  return result.rows;
}

export async function withCommentCounts<T extends FilePostSummary>(
  posts: T[],
): Promise<T[]> {
  const ids = posts.filter((post) => post.published).map((post) => post.id);
  if (!ids.length || !process.env.DATABASE_URL) return posts;
  try {
    const counts = new Map(
      (await fetchCounts(ids)).map((row) => [row.id, row]),
    );
    return posts.map((post) => ({ ...post, ...counts.get(post.id) }));
  } catch {
    console.error("[discussion] Counts unavailable");
    return posts;
  }
}
