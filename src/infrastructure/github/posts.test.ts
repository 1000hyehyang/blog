import {
  savePost,
  deletePost,
  rebuildPostIndex,
  setPostVisibility,
} from "./post-mutations";
import { randomBytes } from "node:crypto";
import {
  getStoredPost,
  getStoredPostsWithSha,
  getStoredPosts,
} from "./post-store";
import { POST_BODY_MAX_BYTES } from "@/domain/post";
import {
  POST_CHUNK_MAX_BYTES,
  POST_HTTP_MAX_BYTES,
  POST_METADATA_MAX_BYTES,
} from "@/lib/post-transfer";
import { savePostRequest } from "@/features/write/post-api";
import {
  POST as stagePostChunk,
  PUT as publishPost,
} from "@/app/api/write/posts/[slug]/route";
import { createPostChunk, readPostTransfer } from "./post-transfer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import {
  parsePostFile,
  serializePostFile,
  type StoredPost,
  type FilePost,
} from "@/lib/content/post-file";
import {
  INDEX_PATH,
  blobSha,
  buildChunks,
  chunkPath,
  decodeChunk,
  indexBucket,
  summarize,
  searchDocument,
  type IndexManifest,
} from "@/lib/content/post-index";
import {
  getAllPosts,
  getPostContent,
  getRecentPostContents,
  getPostSummary,
  isPostPublic,
  getPosts,
  searchPosts,
} from "./posts";
import { invalidatePosts } from "@/lib/writer-api";
import { cacheTag, revalidateTag } from "next/cache";
import { withCommentCounts } from "@/infrastructure/postgres/comment-counts";
import * as site from "@/config/site";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/writer-auth", () => ({
  isWriter: () => true,
  sameOrigin: () => true,
}));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/infrastructure/postgres/comment-counts", () => ({
  withCommentCounts: vi.fn((posts: unknown) => posts),
}));
const sample: StoredPost = {
  id: "a",
  slug: "a",
  title: "title",
  body: "body",
  category: { name: "Art", slug: "art" },
  tags: [],
  coverImage: { src: "" },
  featured: false,
  published: true,
  createdAt: "2026-01-01T00:00:00Z",
  lastEditedAt: null,
  commentsCount: 0,
  reactionsCount: 0,
};
beforeEach(() => {
  vi.stubEnv("CONTENT_SOURCE", "local");
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function githubStore(posts: StoredPost[], indexed = true) {
  for (const [key, value] of Object.entries({
    CONTENT_SOURCE: "github",
    GITHUB_OWNER: "owner",
    GITHUB_REPO: "repo",
    GITHUB_TOKEN: "test",
    GITHUB_CONTENT_BRANCH: "content",
  }))
    vi.stubEnv(key, value);
  const files = new Map(
    posts.map((post) => [
      `content/posts/${post.slug}.md`,
      serializePostFile(post),
    ]),
  );
  if (indexed) {
    const values = posts.map((post) =>
      parsePostFile(serializePostFile(post), post.slug),
    );
    const catalog = buildChunks(
      "catalog",
      values.map((post) => summarize(post, blobSha(serializePostFile(post)))),
    );
    const search = buildChunks(
      "search",
      values.filter((post) => post.published).map(searchDocument),
    );
    const manifest: IndexManifest = {
      version: 1,
      catalog: catalog.refs,
      search: search.refs,
    };
    for (const file of [...catalog.files, ...search.files])
      files.set(file.path, file.content);
    files.set(INDEX_PATH, JSON.stringify(manifest));
  }
  const blobs = new Map(
    [...files.values()].map((content) => [blobSha(content), content]),
  );
  let head = "a".repeat(40);
  const root = "b".repeat(40);
  const staged = new Map<string, Map<string, string>>();
  let pending = files;
  const state = {
    conflict: false,
    invalidTree: false,
    treeInput: null as null | {
      base_tree: string;
      tree: { path: string; content?: string; sha?: null }[];
    },
  };
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const parsed = new URL(url);
    const route = parsed.pathname.replace("/repos/owner/repo", "");
    if (route === "/git/ref/heads/content")
      return Response.json({ object: { sha: head } });
    if (route.startsWith("/contents/")) {
      const content = files.get(route.slice("/contents/".length));
      return content === undefined
        ? new Response(null, { status: 404 })
        : Response.json({
            type: "file",
            encoding:
              Buffer.byteLength(content) > 1_000_000 ? "none" : "base64",
            content:
              Buffer.byteLength(content) > 1_000_000
                ? ""
                : Buffer.from(content).toString("base64"),
            sha: blobSha(content),
          });
    }
    if (route.startsWith("/git/blobs/")) {
      const content = blobs.get(route.split("/").at(-1)!);
      if (content === undefined) throw new Error(`Missing blob: ${route}`);
      return Response.json({
        encoding: "base64",
        content: Buffer.from(content).toString("base64"),
      });
    }
    if (route === "/git/blobs" && init.method === "POST") {
      const { content, encoding } = JSON.parse(init.body as string);
      expect(encoding).toBe("utf-8");
      const sha = blobSha(content);
      blobs.set(sha, content);
      return Response.json({ sha });
    }
    if (route === `/git/commits/${head}`)
      return Response.json({ tree: state.invalidTree ? {} : { sha: root } });
    if (route === "/git/trees" && init.method === "POST") {
      state.treeInput = JSON.parse(init.body as string);
      expect(state.treeInput!.base_tree).toBe(root);
      pending = new Map(files);
      for (const file of state.treeInput!.tree) {
        if (file.sha === null) {
          expect(pending.has(file.path)).toBe(true);
          pending.delete(file.path);
        } else {
          pending.set(file.path, file.content!);
          blobs.set(blobSha(file.content!), file.content!);
        }
      }
      return Response.json({ sha: root });
    }
    if (route === "/git/commits" && init.method === "POST") {
      const body = JSON.parse(init.body as string);
      expect(body.parents).toEqual([head]);
      const sha = blobSha(JSON.stringify(body) + staged.size);
      staged.set(sha, pending);
      return Response.json({ sha });
    }
    if (route === "/git/refs/heads/content" && init.method === "PATCH") {
      const body = JSON.parse(init.body as string);
      expect(body.force).toBe(false);
      if (state.conflict) return new Response(null, { status: 422 });
      head = body.sha;
      files.clear();
      for (const [path, content] of staged.get(head)!) files.set(path, content);
      return Response.json({ object: { sha: head } });
    }
    throw new Error(`Unexpected request: ${route}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { files, blobs, fetchMock, state, head };
}

describe("bounded post publication", () => {
  it.each([
    ["small ASCII", () => "body"],
    ["ASCII", () => "x".repeat(POST_BODY_MAX_BYTES)],
    [
      "Korean and emoji",
      () => "가😀".repeat(Math.floor(POST_BODY_MAX_BYTES / 7)),
    ],
    ["JSON escaping", () => "\u0000".repeat(POST_BODY_MAX_BYTES)],
    [
      "BOM characters at chunk boundaries",
      () => {
        const serialized = JSON.stringify({
          post: {
            ...sample,
            id: "17cf938a-ac2a-4c82-a63a-f35d90d52d29",
            body: "",
          },
          sha: null,
          pinned: { base: [], order: [] },
        });
        const prefix = Buffer.byteLength(
          serialized.slice(0, serialized.indexOf('"body":"') + 8),
        );
        const first = POST_CHUNK_MAX_BYTES - prefix;
        return (
          "x".repeat(first) +
          "\uFEFF" +
          "x".repeat(POST_CHUNK_MAX_BYTES - 3) +
          "\uFEFF" +
          "x".repeat(POST_BODY_MAX_BYTES - first - POST_CHUNK_MAX_BYTES - 3)
        );
      },
    ],
    [
      "high-entropy text",
      () =>
        randomBytes(POST_BODY_MAX_BYTES)
          .toString("base64")
          .slice(0, POST_BODY_MAX_BYTES),
    ],
  ])(
    "publishes a %s body with bounded requests and one atomic commit",
    async (_name, makeBody) => {
      const { files, fetchMock: githubFetch, state } = githubStore([]);
      const requestSizes: number[] = [];
      const responseSizes: number[] = [];
      const methods: string[] = [];
      vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
        if (!url.startsWith("/api/write/posts/")) return githubFetch(url, init);
        const size = Buffer.byteLength(init.body as string);
        requestSizes.push(size);
        if (size > POST_HTTP_MAX_BYTES)
          return new Response("FUNCTION_PAYLOAD_TOO_LARGE", { status: 413 });
        methods.push(init.method!);
        const request = new Request(`https://blog.example${url}`, init);
        const context = { params: Promise.resolve({ slug: "large" }) };
        const response =
          init.method === "POST"
            ? await stagePostChunk(request, context)
            : await publishPost(request, context);
        responseSizes.push(Buffer.byteLength(await response.clone().text()));
        if (init.method === "PUT")
          expect(await response.clone().json()).not.toHaveProperty("post.body");
        if (init.method === "POST") {
          expect(state.treeInput).toBeNull();
          expect(files.has("content/posts/large.md")).toBe(false);
        }
        return response;
      });
      const body = makeBody();
      const result = await savePostRequest(
        "large",
        {
          ...sample,
          id: "17cf938a-ac2a-4c82-a63a-f35d90d52d29",
          body,
        },
        null,
        { base: [], order: [] },
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.message);
      expect(result.post.body).toBe(body);
      expect((await getStoredPost("large"))?.post.body).toBe(body);
      expect(methods.at(-1)).toBe("PUT");
      expect(methods.filter((method) => method === "PUT")).toHaveLength(1);
      const uploads = methods.filter((method) => method === "POST").length;
      if (_name === "small ASCII") expect(uploads).toBe(0);
      else expect(uploads).toBeGreaterThan(1);
      expect(Math.max(...requestSizes)).toBeLessThanOrEqual(
        POST_HTTP_MAX_BYTES,
      );
      expect(Math.max(...responseSizes)).toBeLessThan(POST_METADATA_MAX_BYTES);
      expect(
        githubFetch.mock.calls.filter(
          ([url, init]) =>
            url.includes("/git/refs/") && init?.method === "PATCH",
        ),
      ).toHaveLength(1);
      console.info("[post-transfer-check]", {
        kind: _name,
        bodyBytes: Buffer.byteLength(body),
        requests: requestSizes.length,
        largestRequestBytes: Math.max(...requestSizes),
        largestResponseBytes: Math.max(...responseSizes),
      });
    },
    90_000,
  );

  it("leaves published data untouched if a chunk upload fails", async () => {
    const { files, fetchMock: githubFetch, state } = githubStore([sample]);
    const before = new Map(files);
    let uploads = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (!url.startsWith("/api/write/posts/")) return githubFetch(url, init);
      expect(init.method).toBe("POST");
      if (++uploads === 2)
        return new Response("Upstream failed", { status: 502 });
      return stagePostChunk(new Request(`https://blog.example${url}`, init), {
        params: Promise.resolve({ slug: sample.slug }),
      });
    });
    const result = await savePostRequest(
      sample.slug,
      {
        ...sample,
        body: "x".repeat(POST_BODY_MAX_BYTES),
      },
      blobSha(serializePostFile(sample)),
      { base: [], order: [] },
    );
    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(files).toEqual(before);
    expect(state.treeInput).toBeNull();
  });

  it("rejects oversized, malformed and corrupted transfer content before committing", async () => {
    const { blobs, state } = githubStore([]);
    await expect(
      createPostChunk("x".repeat(POST_CHUNK_MAX_BYTES + 1)),
    ).rejects.toMatchObject({ status: 400 });
    const oversized = "x".repeat(POST_CHUNK_MAX_BYTES + 1);
    const sha = blobSha(oversized);
    blobs.set(sha, oversized);
    await expect(readPostTransfer([sha])).rejects.toMatchObject({
      status: 400,
    });
    const malformed = await createPostChunk("not JSON");
    await expect(readPostTransfer([malformed.sha])).rejects.toMatchObject({
      status: 400,
    });
    const broken = blobSha("expected");
    blobs.set(broken, "different");
    await expect(readPostTransfer([broken])).rejects.toMatchObject({
      status: 502,
    });
    expect(state.treeInput).toBeNull();
  });

  it("rejects invalid publication requests before reading or writing storage", async () => {
    const { fetchMock } = githubStore([]);
    const context = { params: Promise.resolve({ slug: "large" }) };
    for (const payload of [
      { post: sample, sha: null },
      { chunks: Array(100).fill("a".repeat(40)) },
      {
        post: {
          ...sample,
          coverImage: {
            src: `https://example.com/${"x".repeat(POST_METADATA_MAX_BYTES)}`,
          },
        },
        sha: null,
        pinned: { base: [], order: [] },
      },
    ]) {
      const response = await publishPost(
        new Request("https://blog.example/api/write/posts/large", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        context,
      );
      expect(response.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Markdown store", () => {
  it("checks the current public catalog for discussion access after unpublishing, republishing and deletion", async () => {
    githubStore([sample]);
    expect(await isPostPublic(sample.id)).toBe(true);
    githubStore([{ ...sample, published: false }]);
    expect(await isPostPublic(sample.id)).toBe(false);
    githubStore([sample]);
    expect(await isPostPublic(sample.id)).toBe(true);
    await deletePost(sample.slug, blobSha(serializePostFile(sample)));
    expect(await isPostPublic(sample.id)).toBe(false);
  });
  it("saves, searches across index boundaries, rereads and edits a maximum-size post", async () => {
    const { files } = githubStore([]);
    const body = "x".repeat(POST_BODY_MAX_BYTES - 30) + "끝 검색어 😀";
    const start = performance.now();
    const saved = await savePost(
      "large",
      { ...sample, id: undefined, body },
      null,
    );
    expect((await getStoredPost("large"))?.post.body).toBe(body);
    expect((await getPostContent(saved.post.id))?.body).toBe(body);
    const document = searchDocument(saved.post);
    const boundary = document.text.slice(99_995, 100_005);
    expect((await searchPosts(boundary)).totalCount).toBe(1);
    expect((await searchPosts("끝 검색어 😀")).totalCount).toBe(1);
    const edited = await savePost(
      "large",
      { ...saved.post, body: body.slice(0, -30) + "재편집 검색어" },
      saved.sha,
    );
    expect((await getStoredPost("large"))?.post.body).toBe(edited.post.body);
    expect((await searchPosts("재편집 검색어")).totalCount).toBe(1);
    expect((await searchPosts("끝 검색어 😀")).totalCount).toBe(0);
    expect(files.get("content/posts/large.md")).toContain("재편집 검색어");
    console.info("[size-check]", {
      bodyBytes: Buffer.byteLength(body),
      elapsedMs: Math.round(performance.now() - start),
    });
  }, 60_000);
  it("reads public content for RSS without querying comments", async () => {
    githubStore([
      sample,
      { ...sample, slug: "draft", id: "draft", published: false },
    ]);
    expect((await getPostContent(sample.id))?.body).toBe(sample.body);
    expect(await getPostContent("draft")).toBeNull();
    expect((await getRecentPostContents(10)).map((post) => post?.id)).toEqual([
      sample.id,
    ]);
    expect(withCommentCounts).not.toHaveBeenCalled();
    await getPostSummary(sample.id);
    expect(withCommentCounts).not.toHaveBeenCalled();
    await getPosts();
    expect(withCommentCounts).toHaveBeenCalledOnce();
  });
  it("preserves first publication and only advances modification dates for content changes", async () => {
    githubStore([]);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
    const published = await savePost(
      "first",
      { ...sample, id: undefined },
      null,
    );
    expect(published.post.createdAt).toBe("2026-02-01T00:00:00.000Z");
    expect(published.post.publishedAt).toBe("2026-02-01T00:00:00.000Z");
    expect(published.post.lastEditedAt).toBeNull();
    vi.setSystemTime(new Date("2026-03-01T00:00:00Z"));
    const unchanged = await savePost("first", published.post, published.sha);
    expect(unchanged.post.lastEditedAt).toBeNull();
    const edited = await savePost(
      "first",
      { ...unchanged.post, body: "new body" },
      unchanged.sha,
    );
    expect(edited.post.lastEditedAt).toBe("2026-03-01T00:00:00.000Z");
    vi.setSystemTime(new Date("2026-04-01T00:00:00Z"));
    const featured = await savePost(
      "first",
      { ...edited.post, featured: true },
      edited.sha,
    );
    expect(featured.post.publishedAt).toBe(published.post.publishedAt);
    expect(featured.post.lastEditedAt).toBe(edited.post.lastEditedAt);
  });
  it("does not repeat the first page for invalid or out-of-range pages", async () => {
    githubStore([
      sample,
      {
        ...sample,
        id: "b",
        slug: "b",
        category: { name: "Study", slug: "study" },
      },
      { ...sample, id: "private", slug: "private", published: false },
    ]);
    for (const page of [0, -1, 2, 99, Number.NaN]) {
      expect(await getPosts({ category: "art", page })).toMatchObject({
        posts: [],
        page: 0,
        totalPages: 1,
      });
    }
    expect((await getPosts({ page: 2 })).posts).toEqual([]);
    expect((await searchPosts("title", { page: 2 })).posts).toEqual([]);
  });
  it("publishes with the draft ID, keeps existing IDs immutable and rejects duplicate or invalid new IDs", async () => {
    const id = "b4300eb9-7058-4f2b-82e0-857745ccc2a9";
    const { fetchMock } = githubStore([]);
    const created = await savePost("first", { ...sample, id }, null);
    expect(created.post.id).toBe(id);
    const edited = await savePost(
      "first",
      { ...sample, id: "changed-id" },
      created.sha,
    );
    expect(edited.post.id).toBe(id);
    const writes = fetchMock.mock.calls.filter(
      ([, init]) => init?.method === "PATCH",
    ).length;
    await expect(savePost("second", { ...sample, id }, null)).rejects.toThrow(
      "Duplicate post ID",
    );
    await expect(
      savePost("second", { ...sample, id: "../invalid" }, null),
    ).rejects.toThrow();
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH"),
    ).toHaveLength(writes);
  });
  it("looks up published posts by ID rather than storage slug and omits bodies from lists", async () => {
    expect((await getPostContent("fixture-id-8"))?.slug).toBe("post-8");
    expect(await getPostContent("post-8")).toBeNull();
    expect(await getPostSummary("fixture-id-8")).not.toHaveProperty("body");
    const posts = await getAllPosts();
    expect(posts).toHaveLength(8);
    expect(posts.every((post) => !("body" in post))).toBe(true);
    const first = await getPosts({ first: 2, sort: "oldest" });
    const second = await getPosts({
      first: 2,
      page: 2,
      sort: "oldest",
    });
    expect(first.totalPages).toBe(4);
    expect(
      new Set([...first.posts, ...second.posts].map((post) => post.slug)).size,
    ).toBe(4);
  });
  it("round-trips committed Markdown bodies and optional series metadata", async () => {
    for (const name of await readdir("tests/fixtures/posts")) {
      if (!name.endsWith(".md")) continue;
      const post = parsePostFile(
        await readFile(`tests/fixtures/posts/${name}`, "utf8"),
        name.slice(0, -3),
      );
      expect(parsePostFile(serializePostFile(post), post.slug).body).toBe(
        post.body,
      );
    }
    expect(
      parsePostFile(serializePostFile({ ...sample, series: "react" }), "a"),
    ).toMatchObject({ series: "react" });
  });
  it("treats a missing local directory as empty", async () => {
    vi.stubEnv("LOCAL_CONTENT_PATH", "tests/fixtures/no-posts-directory");
    expect(await getStoredPostsWithSha()).toEqual([]);
  });
  it("requires a real remote branch and never falls back to local data", async () => {
    const { fetchMock } = githubStore([], false);
    fetchMock.mockImplementation(
      async () => new Response(null, { status: 404 }),
    );
    await expect(getStoredPosts()).rejects.toMatchObject({ status: 503 });
    await expect(getAllPosts()).rejects.toMatchObject({ status: 503 });
  });
  it("supports an existing empty branch", async () => {
    githubStore([], false);
    expect(await getStoredPostsWithSha()).toEqual([]);
    expect(await getAllPosts()).toEqual([]);
  });
  it("creates the first post and index atomically on an empty branch", async () => {
    const { files, state } = githubStore([], false);
    const result = await savePost("first", { ...sample, id: undefined }, null);
    expect(result.post.slug).toBe("first");
    expect(result.post.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(files.has("content/posts/first.md")).toBe(true);
    expect(files.has(INDEX_PATH)).toBe(true);
    expect(state.treeInput!.tree.some(({ path }) => path === INDEX_PATH)).toBe(
      true,
    );
    expect((await getAllPosts()).map(({ slug }) => slug)).toEqual(["first"]);
    expect((await searchPosts("body")).totalCount).toBe(1);
  });
  it("does not scan unindexed Markdown during GitHub reads or searches", async () => {
    const { fetchMock } = githubStore([sample], false);
    expect(await getAllPosts()).toEqual([]);
    expect(await getStoredPostsWithSha()).toEqual([]);
    expect((await searchPosts("body")).totalCount).toBe(0);
    expect(await getPostContent(sample.id)).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        /\/git\/(trees|blobs)\/|\/contents\/content\/posts/.test(url),
      ),
    ).toBe(false);
  });
});

describe("indexed reads and immediate writes", () => {
  it("queries and paginates a full category by series without exposing private posts or bodies", async () => {
    const category = { name: "Essay", slug: "essay" };
    const selected = Array.from({ length: 13 }, (_, index) => ({
      ...sample,
      category,
      id: `series-${index}`,
      slug: `series-${index}`,
      series: "life-updates",
    }));
    const other = Array.from({ length: 13 }, (_, index) => ({
      ...sample,
      category,
      id: `other-${index}`,
      slug: `other-${index}`,
      createdAt: "2026-02-01T00:00:00Z",
    }));
    githubStore([
      ...selected,
      ...other,
      { ...selected[0], id: "private", slug: "private", published: false },
    ]);
    const all = await getPosts({ category: "essay" });
    expect(all.totalCount).toBe(26);
    expect(all.posts.every((post) => !post.series)).toBe(true);
    const first = await getPosts({
      category: "essay",
      series: "life-updates",
    });
    expect(first.totalCount).toBe(13);
    expect(first.posts).toHaveLength(12);
    expect(
      first.posts.every(
        (post) => post.series === "life-updates" && !("body" in post),
      ),
    ).toBe(true);
    const second = await getPosts({
      category: "essay",
      series: "life-updates",
      page: 2,
    });
    expect(first.totalPages).toBe(2);
    expect(second.posts).toHaveLength(1);
    expect(
      new Set([...first.posts, ...second.posts].map((post) => post.id)).size,
    ).toBe(13);
  });
  it("excludes configured categories from listings and feed contents while keeping search", async () => {
    const noticePost: StoredPost = {
      ...sample,
      id: "notice-1",
      slug: "notice-1",
      title: "공지 테스트",
      category: { slug: "notice", name: "Notice" },
      createdAt: "2026-03-01T00:00:00Z",
    };
    const regularPost: StoredPost = {
      ...sample,
      id: "dev-1",
      slug: "dev-1",
      title: "일반 포스트",
      category: { slug: "development", name: "Development" },
      createdAt: "2026-02-01T00:00:00Z",
    };
    githubStore([noticePost, regularPost]);

    expect(
      (await getAllPosts({ excludeCategories: ["notice"] })).map(
        ({ slug }) => slug,
      ),
    ).toEqual(["dev-1"]);
    const paged = await getPosts({ excludeCategories: ["notice"] });
    expect(paged.totalCount).toBe(1);
    expect(paged.posts.map(({ slug }) => slug)).toEqual(["dev-1"]);
    expect(
      (await getRecentPostContents(10, { excludeCategories: ["notice"] })).map(
        (post) => post?.slug,
      ),
    ).toEqual(["dev-1"]);
    expect((await searchPosts("공지")).posts.map(({ slug }) => slug)).toEqual([
      "notice-1",
    ]);
  });
  it("lists series posts newest first and supports oldest-first pagination", async () => {
    const older = { ...sample, series: "life-updates" };
    const newer = {
      ...older,
      id: "newer",
      slug: "newer",
      createdAt: "2026-02-01T00:00:00Z",
    };
    githubStore([
      older,
      newer,
      { ...newer, id: "other", slug: "other", series: "other-series" },
    ]);
    expect(
      (await getPosts({ series: "life-updates" })).posts.map(
        ({ slug }) => slug,
      ),
    ).toEqual(["newer", "a"]);
    const first = await getPosts({
      series: "life-updates",
      sort: "oldest",
      first: 1,
    });
    expect(first.posts.map(({ slug }) => slug)).toEqual(["a"]);
    const second = await getPosts({
      series: "life-updates",
      sort: "oldest",
      first: 1,
      page: 2,
    });
    expect(second.posts.map(({ slug }) => slug)).toEqual(["newer"]);
  });
  it("clears series metadata when omitted after changing category or selecting no series", async () => {
    const original: StoredPost = {
      ...sample,
      category: { slug: "development", name: "Development" },
      series: "react",
    };
    const { files } = githubStore([original]);
    const saved = await savePost(
      "a",
      sample,
      blobSha(serializePostFile(original)),
    );
    expect(saved.post.series).toBeUndefined();
    expect(
      parsePostFile(files.get("content/posts/a.md")!, "a").series,
    ).toBeUndefined();
    expect(
      (await getPosts({ category: "development", series: "react" })).posts,
    ).toEqual([]);
  });
  it("lists 5,000 articles, paginates categories, and reads only the selected detail body", async () => {
    const posts = Array.from({ length: 5000 }, (_, index) => ({
      ...sample,
      id: `id-${index}`,
      slug: `post-${index + 1}`,
      body: `Body ${index}`,
    }));
    const { fetchMock, files } = githubStore(posts);
    const page = await getPosts({ category: "art" });
    expect(page.totalCount).toBe(posts.length);
    expect(page.posts).toHaveLength(12);
    expect(page.posts.map(({ slug }) => slug)).toEqual(
      posts.slice(0, page.posts.length).map(({ slug }) => slug),
    );
    expect(page.posts.every((post) => !("body" in post))).toBe(true);
    const second = await getPosts({
      category: "art",
      page: 2,
    });
    expect(
      new Set([...page.posts, ...second.posts].map(({ slug }) => slug)).size,
    ).toBe(24);
    expect(
      fetchMock.mock.calls.some(([url]) =>
        url.includes("/contents/content/posts"),
      ),
    ).toBe(false);
    const bodyShas = new Set(
      [...files]
        .filter(([path]) => path.startsWith("content/posts/"))
        .map(([, content]) => blobSha(content)),
    );
    expect(
      fetchMock.mock.calls.some(([url]) =>
        bodyShas.has(url.split("/").at(-1)!),
      ),
    ).toBe(false);
    const count = fetchMock.mock.calls.length;
    const selected = posts.at(-1)!;
    expect((await getPostContent(selected.id))?.body).toBe(selected.body);
    expect(
      fetchMock.mock.calls
        .slice(count)
        .filter(([url]) => bodyShas.has(url.split("/").at(-1)!)),
    ).toHaveLength(1);
    const beforeSearch = fetchMock.mock.calls.length;
    for (let i = 0; i < 2; i++) {
      const result = await searchPosts(selected.body.toLowerCase());
      expect(result.posts.map(({ id }) => id)).toEqual([selected.id]);
    }
    expect(
      fetchMock.mock.calls
        .slice(beforeSearch)
        .some(([url]) => bodyShas.has(url.split("/").at(-1)!)),
    ).toBe(false);
    expect((await getStoredPostsWithSha())[0].post).not.toHaveProperty("body");
  }, 15_000);
  it("searches post fields on the server, paginates, and excludes private posts", async () => {
    const posts = Array.from({ length: 25 }, (_, index) => ({
      ...sample,
      id: `id-${index}`,
      slug: `post-${index + 1}`,
      body: "ordinary ".repeat(100) + "본문끝 검색어",
      tags: ["UniqueTag"],
    }));
    posts.push({
      ...sample,
      id: "private",
      slug: "private",
      published: false,
      body: "본문끝 검색어 private-secret",
    });
    const { fetchMock } = githubStore(posts);
    for (const query of [sample.title, sample.category.name, " UNIQUETAG "])
      expect((await searchPosts(query)).totalCount).toBe(25);
    expect((await searchPosts("없는 검색어")).totalCount).toBe(0);
    expect((await searchPosts("  ")).totalCount).toBe(0);
    const first = await searchPosts("본문끝 검색어");
    expect(first.totalCount).toBe(25);
    expect(first.posts).toHaveLength(12);
    const second = await searchPosts("본문끝 검색어", {
      page: 2,
    });
    expect(
      new Set([...first.posts, ...second.posts].map(({ slug }) => slug)).size,
    ).toBe(24);
    expect((await searchPosts("private-secret")).totalCount).toBe(0);
    expect(await getPostContent("private")).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        url.includes("/contents/content/posts"),
      ),
    ).toBe(false);
    expect(first.posts.every((post) => !("body" in post))).toBe(true);
  });
  it("updates title, body, category, series and search with immediate tag invalidation", async () => {
    const getCategory = site.getCategoryNavigation;
    vi.spyOn(site, "getCategoryNavigation").mockImplementation((slug) => {
      const category = getCategory(slug);
      return category?.category === "development"
        ? {
            ...category,
            series: [{ slug: "fixture-series", label: "테스트 시리즈" }],
          }
        : category;
    });
    const { files } = githubStore([sample]);
    await getPosts();
    await getPostContent("a");
    await searchPosts("body");
    const result = await savePost(
      "a",
      {
        ...sample,
        title: "새 제목",
        body: "완전히 새 본문",
        category: { slug: "development", name: "forged" },
        series: "fixture-series",
      },
      blobSha(serializePostFile(sample)),
    );
    invalidatePosts();
    expect(cacheTag).toHaveBeenCalledWith("posts");
    expect(revalidateTag).toHaveBeenCalledWith("posts", { expire: 0 });
    expect(result.post.category.name).toBe("Development");
    expect((await getPostContent("a"))?.body).toBe("완전히 새 본문");
    expect((await getPosts({ category: "art" })).posts).toEqual([]);
    expect(
      (await getPosts({ category: "development", series: "fixture-series" }))
        .posts[0].title,
    ).toBe("새 제목");
    expect((await searchPosts("body")).totalCount).toBe(0);
    expect((await searchPosts("완전히 새 본문")).totalCount).toBe(1);
    expect(parsePostFile(files.get("content/posts/a.md")!, "a").series).toBe(
      "fixture-series",
    );
  });
  it("removes deleted articles from the catalog, detail, search, and cached reads", async () => {
    const { files } = githubStore([sample]);
    await getPostContent("a");
    await searchPosts("body");
    await deletePost("a", blobSha(serializePostFile(sample)));
    invalidatePosts();
    expect(await getAllPosts()).toEqual([]);
    expect(await getPostContent("a")).toBeNull();
    expect((await searchPosts("body")).totalCount).toBe(0);
    expect(files.has("content/posts/a.md")).toBe(false);
    expect(await getStoredPostsWithSha()).toEqual([]);
  });
  it("does not read unrelated bodies or rewrite unrelated search groups during an indexed edit", async () => {
    const other = { ...sample, slug: "b", id: "other" };
    expect(indexBucket(other.slug)).not.toBe(indexBucket(sample.slug));
    const { state, files, fetchMock } = githubStore([sample, other]);
    const before: IndexManifest = JSON.parse(files.get(INDEX_PATH)!);
    await savePost(
      "a",
      { ...sample, body: "edited" },
      blobSha(serializePostFile(sample)),
    );
    const after: IndexManifest = JSON.parse(files.get(INDEX_PATH)!);
    expect(
      after.search.filter(({ bucket }) => bucket === indexBucket(other.slug)),
    ).toEqual(
      before.search.filter(({ bucket }) => bucket === indexBucket(other.slug)),
    );
    expect(
      state.treeInput!.tree.filter(({ path }) =>
        path.startsWith("content/posts/"),
      ),
    ).toHaveLength(1);
    const otherSha = blobSha(serializePostFile(other));
    expect(
      fetchMock.mock.calls.some(
        ([url]) =>
          url.endsWith(`/git/blobs/${otherSha}`) ||
          url.includes(`/content/posts/${other.slug}.md`),
      ),
    ).toBe(false);
  });
  it("rejects stale SHA, invalid series, remote private writes, and concurrent branch updates", async () => {
    const { files, fetchMock, state } = githubStore([sample]);
    const sha = blobSha(serializePostFile(sample));
    await expect(savePost("a", sample, "f".repeat(40))).rejects.toMatchObject({
      status: 409,
    });
    await expect(deletePost("a", "f".repeat(40))).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      setPostVisibility("a", "f".repeat(40), false),
    ).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      savePost("a", { ...sample, series: "react" }, sha),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      savePost("a", { ...sample, published: false }, sha),
    ).rejects.toThrow();
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
    state.conflict = true;
    await expect(
      savePost("a", { ...sample, title: "conflict" }, sha),
    ).rejects.toMatchObject({ status: 409 });
    expect(parsePostFile(files.get("content/posts/a.md")!, "a").title).toBe(
      sample.title,
    );
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH"),
    ).toHaveLength(1);
  });
  it("toggles visibility atomically, syncing the public catalog and search index", async () => {
    const pinnedSample = {
      ...sample,
      featured: true,
      featuredOrder: 0,
      publishedAt: "2026-01-02T00:00:00.000Z",
    };
    const { files } = githubStore([pinnedSample]);
    const initialSha = blobSha(serializePostFile(pinnedSample));

    const unpublished = await setPostVisibility("a", initialSha, false);
    expect(unpublished.publicChanged).toBe(true);
    expect(unpublished.post).toMatchObject({
      published: false,
      featured: false,
      featuredOrder: undefined,
      publishedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(parsePostFile(files.get("content/posts/a.md")!, "a").published).toBe(
      false,
    );
    expect(await getAllPosts()).toHaveLength(0);
    expect((await searchPosts(pinnedSample.title)).posts).toHaveLength(0);

    const republished = await setPostVisibility("a", unpublished.sha, true);
    expect(republished.publicChanged).toBe(true);
    expect(republished.post).toMatchObject({
      published: true,
      publishedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(await getAllPosts()).toHaveLength(1);
    expect((await searchPosts(pinnedSample.title)).posts).toHaveLength(1);
  });
  it("rebuilds over 1,000 files from a checkout while preserving original blob hashes", async () => {
    const posts = Array.from({ length: 1001 }, (_, index) => ({
      ...sample,
      id: `id-${index}`,
      slug: `post-${index + 1}`,
    }));
    const store = githubStore(posts, false);
    const original = store.files.get("content/posts/post-1.md")!;
    const reformatted = original.replace('  "id":', '    "id":');
    store.files.set("content/posts/post-1.md", reformatted);
    store.blobs.set(blobSha(reformatted), reformatted);
    const result = await rebuildPostIndex({
      ref: store.head,
      posts: [...store.files].map(([filePath, content]) => ({
        post: parsePostFile(content, filePath.split("/").at(-1)!.slice(0, -3)),
        sha: blobSha(content),
      })),
    });
    expect(result.posts).toBe(1001);
    const entry = (await getStoredPostsWithSha()).find(
      ({ post }) => post.slug === "post-1",
    )!;
    expect(entry.sha).toBe(blobSha(reformatted));
    expect(store.files.get("content/posts/post-1.md")).toBe(reformatted);
    expect(
      store.fetchMock.mock.calls.some(([url]) =>
        url.includes("/contents/content/posts?"),
      ),
    ).toBe(false);
  });
  it("builds an index from a Git checkout snapshot without requesting individual Markdown blobs", async () => {
    const { head, files, fetchMock } = githubStore([sample], false);
    const content = files.get("content/posts/a.md")!;
    expect(
      await rebuildPostIndex({
        ref: head,
        posts: [{ post: parsePostFile(content, "a"), sha: blobSha(content) }],
      }),
    ).toEqual({ posts: 1, published: 1 });
    expect(
      fetchMock.mock.calls.some(
        ([url]) =>
          url.includes("/git/blobs/") ||
          url.includes("/contents/content/posts"),
      ),
    ).toBe(false);
    expect(files.get("content/posts/a.md")).toBe(content);
    expect((await getPostContent("a"))?.body).toBe(sample.body);
  });
});

describe("atomic pinned ordering", () => {
  const first = { ...sample, featured: true, featuredOrder: 0 };
  const second = {
    ...sample,
    slug: "b",
    id: "b",
    featured: true,
    featuredOrder: 1,
    body: "# 원문\n\n그대로 보존\n",
  };
  it("returns current pins after rank-only SHA changes, then saves after explicit resolution without accepting content conflicts", async () => {
    const { files, fetchMock } = githubStore([first, second]);
    const originalSha = blobSha(serializePostFile(second));
    await savePost("a", first, blobSha(serializePostFile(first)), {
      base: ["a", "b"],
      order: ["b", "a"],
    });
    const writes = fetchMock.mock.calls.filter(
      ([, init]) => init?.method === "PATCH",
    ).length;
    await expect(
      savePost("b", { ...second, body: "Local edited body" }, originalSha, {
        base: ["a", "b"],
        order: ["b", "a"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      conflict: { kind: "pinned", posts: [{ slug: "b" }, { slug: "a" }] },
    });
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH"),
    ).toHaveLength(writes);
    await savePost("b", { ...second, body: "Local edited body" }, originalSha, {
      base: ["b", "a"],
      order: ["b", "a"],
    });
    expect(parsePostFile(files.get("content/posts/b.md")!, "b").body).toBe(
      "Local edited body",
    );
    await expect(
      savePost("b", { ...second, body: "Stale overwrite" }, originalSha, {
        base: ["b", "a"],
        order: ["b", "a"],
      }),
    ).rejects.toMatchObject({
      status: 409,
      conflict: { kind: "post", id: "b" },
    });
    expect(parsePostFile(files.get("content/posts/b.md")!, "b").body).toBe(
      "Local edited body",
    );
  });
  it("commits edited content, changed ranks, catalog and search together while preserving other bodies", async () => {
    const { files, state, fetchMock } = githubStore([first, second]);
    const result = await savePost(
      "a",
      { ...first, title: "수정", body: "새 **본문**" },
      blobSha(serializePostFile(first)),
      { base: ["a", "b"], order: ["b", "a"] },
    );
    expect(result.post).toMatchObject({ excerpt: "새 본문", featuredOrder: 1 });
    expect(result.sha).toMatch(/^[a-f0-9]{40}$/);
    expect(parsePostFile(files.get("content/posts/b.md")!, "b")).toMatchObject({
      body: second.body,
      featuredOrder: 0,
      lastEditedAt: second.lastEditedAt,
    });
    expect(state.treeInput!.tree.some(({ path }) => path === INDEX_PATH)).toBe(
      true,
    );
    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH"),
    ).toHaveLength(1);
    expect(
      (await getPosts()).posts.find(({ slug }) => slug === "b")?.featuredOrder,
    ).toBe(0);
  });
  it("unpins selected posts without changing their body", async () => {
    const { files } = githubStore([first, second]);
    await savePost("a", first, blobSha(serializePostFile(first)), {
      base: ["a", "b"],
      order: ["a"],
    });
    expect(parsePostFile(files.get("content/posts/b.md")!, "b")).toMatchObject({
      body: second.body,
      featured: false,
    });
  });
  it("rejects stale/duplicate/unknown pinned lists and invalid base trees before writes", async () => {
    const { state, fetchMock } = githubStore([first, second]);
    for (const pinned of [
      { base: ["b", "a"], order: ["a", "b"] },
      { base: ["a", "b"], order: ["b"] },
      { base: ["a", "b"], order: ["a", "a"] },
      { base: ["a", "b"], order: ["a", "unknown"] },
    ])
      await expect(
        savePost("a", first, blobSha(serializePostFile(first)), pinned),
      ).rejects.toMatchObject({ status: pinned.base[0] === "b" ? 409 : 400 });
    state.invalidTree = true;
    await expect(
      savePost("a", first, blobSha(serializePostFile(first)), {
        base: ["a", "b"],
        order: ["b", "a"],
      }),
    ).rejects.toMatchObject({ status: 502 });
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });
});

it("splits large search groups into bounded cache entries even with long Korean bodies", () => {
  const posts: FilePost[] = [];
  for (let index = 0; posts.length < 3; index++) {
    const slug = `post-${index + 1}`;
    if (indexBucket(slug) === indexBucket("a"))
      posts.push({
        ...sample,
        slug,
        id: slug,
        body: "한".repeat(200_000),
        excerpt: "한",
      });
  }
  const search = buildChunks("search", posts.map(searchDocument));
  expect(search.refs).toHaveLength(3);
  for (const file of search.files) {
    expect(
      Buffer.byteLength(JSON.stringify(decodeChunk(file.content))),
    ).toBeLessThanOrEqual(750_000);
    expect(file.path).toBe(chunkPath("search", blobSha(file.content)));
  }
});
