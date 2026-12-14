import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { parsePostFile } from "@/lib/content/post-file";
import { withCommentCounts } from "./comment-counts";
const query = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("./db", () => ({
  database: () => ({ query }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
});

it("batches published IDs, never reads bodies and preserves articles on database failure", async () => {
  vi.stubEnv("DATABASE_URL", "test");
  const first = parsePostFile(
    await readFile("tests/fixtures/posts/post-1.md", "utf8"),
    "post-1",
  );
  const second = { ...first, id: "article-2", slug: "post-2" };
  const draft = { ...first, id: "draft", published: false };
  query.mockResolvedValueOnce({
    rows: [
      { id: second.id, commentsCount: 3, reactionsCount: 2 },
      { id: first.id, commentsCount: 12, reactionsCount: 7 },
    ],
  });
  expect(await withCommentCounts([first, second, draft])).toEqual([
    { ...first, commentsCount: 12, reactionsCount: 7 },
    { ...second, commentsCount: 3, reactionsCount: 2 },
    draft,
  ]);
  expect(query).toHaveBeenCalledWith(expect.not.stringMatching(/\bbody\b/), [
    [first.id, second.id],
  ]);
  query.mockRejectedValueOnce(new Error("offline"));
  expect(await withCommentCounts([first])).toEqual([first]);
});
