import { readFile } from "node:fs/promises";
import { Client } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL을 설정해 주세요.");
const sql = await readFile(
  new URL("../db/001-discussion.sql", import.meta.url),
  "utf8",
);
const client = new Client({ connectionString });
await client.connect();
try {
  await client.query(sql);
  console.log("댓글 및 좋아요 테이블 준비 완료");
} finally {
  await client.end();
}
