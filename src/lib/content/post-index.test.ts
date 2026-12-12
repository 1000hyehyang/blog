import { expect, it } from "vitest";
import {
  buildChunks,
  buildPostIndex,
  blobSha,
  catalogSchema,
  chunkPath,
  decodeChunk,
  searchSchema,
  matchingSearchSlugs,
} from "./post-index";

it("round-trips the catalog and only indexes published text for search", () => {
  const post = {
    slug: "first",
    id: "stable-id",
    title: "한글 제목",
    body: "Public body",
    excerpt: "",
    category: { name: "Art", slug: "art" },
    tags: [],
    coverImage: { src: "" },
    published: true,
    featured: false,
    createdAt: "2026-01-01T00:00:00Z",
    lastEditedAt: null,
    commentsCount: 0,
    reactionsCount: 0,
  };
  const posts = [
    { post, sha: blobSha("first") },
    {
      post: {
        ...post,
        slug: "second",
        id: "private-id",
        published: false,
        body: "private",
      },
      sha: blobSha("second"),
    },
  ];
  const { manifest, files, published } = buildPostIndex(posts);
  expect(published).toBe(1);
  function read(kind: "catalog" | "search", sha: string) {
    const file = files.find(({ path }) => path === chunkPath(kind, sha))!;
    expect(blobSha(file.content)).toBe(sha);
    return decodeChunk(file.content);
  }
  const entries = manifest.catalog.flatMap(({ sha }) =>
    catalogSchema.parse(read("catalog", sha)),
  );
  expect(entries.map(({ post }) => post.id).sort()).toEqual([
    "private-id",
    "stable-id",
  ]);
  const documents = manifest.search.flatMap(({ sha }) =>
    searchSchema.parse(read("search", sha)),
  );
  expect(documents.map(({ slug }) => slug)).toEqual(["first"]);
  expect(matchingSearchSlugs(documents, "한글 제목")).toEqual(["first"]);
  expect(() =>
    buildPostIndex([
      posts[0],
      { ...posts[1], post: { ...post, slug: "second" } },
    ]),
  ).toThrow("Duplicate post ID");
});

it("matches unique queries crossing chunk boundaries and preserves surrogate pairs", () => {
  const text =
    "x".repeat(99_990) + "boundary-token-unique 😀" + "y".repeat(800_000);
  const chunks = buildChunks("search", [{ slug: "large", text }]);
  expect(chunks.files.length).toBeGreaterThan(1);
  const documents = chunks.files
    .reverse()
    .flatMap(({ content }) => searchSchema.parse(decodeChunk(content)));
  expect(matchingSearchSlugs(documents, "boundary-token-unique 😀")).toEqual([
    "large",
  ]);
  expect(matchingSearchSlugs(documents, "unmatched")).toEqual([]);
  expect(matchingSearchSlugs(documents, "y")).toEqual(["large"]);
  expect(documents.every(({ text }) => !/[\uD800-\uDBFF]$/.test(text))).toBe(
    true,
  );
});

it("keeps worst-case JSON escaping within the decompression bound", () => {
  const chunks = buildChunks("search", [
    { slug: "large", text: "\u0000".repeat(300_000) },
  ]);
  for (const { content } of chunks.files)
    expect(() => decodeChunk(content)).not.toThrow();
});
