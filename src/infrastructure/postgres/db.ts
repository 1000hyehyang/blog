import "server-only";
import { Pool } from "pg";

const globalDB = globalThis as typeof globalThis & { discussionPool?: Pool };

export function database() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is missing");
  if (!globalDB.discussionPool) {
    const pool = new Pool({
      connectionString,
      max: 3,
      // The isolated Playwright database serves one socket at a time.
      ...(process.env.BLOG_E2E === "1" && { max: 1, maxUses: 1 }),
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000,
    });
    pool.on("error", () =>
      console.error("[discussion] Database connection lost"),
    );
    globalDB.discussionPool = pool;
  }
  return globalDB.discussionPool;
}
