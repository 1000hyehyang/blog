import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheLife } from "next/cache";

import type { Post } from "@/domain/post";
import { getPostSummary } from "@/infrastructure/github/posts";

const remote = vi.hoisted(() => ({
  agents: [] as Array<{
    connect: {
      lookup: (
        hostname: string,
        options: unknown,
        callback: (error: null, address: string, family: number) => void,
      ) => void;
    };
  }>,
  fetch: vi.fn(),
  lookup: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/infrastructure/github/posts", () => ({ getPostSummary: vi.fn() }));
vi.mock("node:dns/promises", () => ({
  default: { lookup: remote.lookup },
  lookup: remote.lookup,
}));
vi.mock("undici", () => ({
  Agent: class {
    constructor(options: (typeof remote.agents)[number]) {
      remote.agents.push(options);
    }

    close() {
      return Promise.resolve();
    }
  },
  fetch: remote.fetch,
}));

describe("self-hosted link preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    remote.agents.length = 0;
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://blog.example.com");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("checks each redirect and logs no destination or upstream error details", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    remote.lookup
      .mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }])
      .mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    remote.fetch.mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "https://redirect.example/path?key=private" },
      }),
    );
    const { getLinkPreview } = await import("./link-preview");
    const url = "https://external.example/post";
    await expect(getLinkPreview(url)).resolves.toMatchObject({
      title: "external.example",
    });
    expect(remote.lookup).toHaveBeenCalledTimes(2);
    expect(remote.fetch).toHaveBeenCalledTimes(1);
    remote.lookup.mockRejectedValueOnce(
      new Error("sensitive upstream response"),
    );
    await getLinkPreview(url);
    expect(log.mock.calls).toEqual([
      ["[link-preview] Failed to load metadata."],
      ["[link-preview] Failed to load metadata."],
    ]);
  });

  it("uses existing post data instead of fetching the deployed page", async () => {
    vi.mocked(getPostSummary).mockResolvedValue({
      title: "Internal post",
      excerpt: "Internal description",
      coverImage: { src: "https://images.example.com/cover.png" },
      published: true,
    } as Post);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { getLinkPreview } = await import("./link-preview");

    await expect(
      getLinkPreview("https://blog.example.com/20"),
    ).resolves.toMatchObject({
      title: "Internal post",
      description: "Internal description",
      image: "https://images.example.com/cover.png",
      siteName: "1000hyehyang Blog",
    });
    expect(getPostSummary).toHaveBeenCalledWith("20");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("connects to the public address that was checked", async () => {
    remote.lookup.mockResolvedValue([
      { address: "8.8.8.8", family: 4 },
      { address: "1.1.1.1", family: 4 },
    ]);
    remote.fetch.mockResolvedValue(
      new Response("<title>External post</title>", {
        headers: { "content-type": "text/html" },
      }),
    );
    const { getLinkPreview } = await import("./link-preview");

    await expect(
      getLinkPreview("https://external.example/post"),
    ).resolves.toMatchObject({ title: "External post" });

    const callback = vi.fn();
    remote.agents[0].connect.lookup("external.example", {}, callback);
    expect(callback).toHaveBeenCalledWith(null, "8.8.8.8", 4);
    remote.agents[0].connect.lookup(
      "external.example",
      { all: true },
      callback,
    );
    expect(callback).toHaveBeenLastCalledWith(null, [
      { address: "8.8.8.8", family: 4 },
      { address: "1.1.1.1", family: 4 },
    ]);
  });

  it("rejects a destination set containing a private address", async () => {
    remote.lookup.mockResolvedValue([
      { address: "8.8.8.8", family: 4 },
      { address: "127.0.0.1", family: 4 },
    ]);
    const { getLinkPreview } = await import("./link-preview");

    await expect(
      getLinkPreview("https://external.example/post"),
    ).resolves.toMatchObject({ title: "external.example" });
    expect(remote.fetch).not.toHaveBeenCalled();
  });

  it("keeps metadata from a page whose body exceeds the preview limit", async () => {
    remote.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    remote.fetch.mockResolvedValue(
      new Response(
        '<meta property="og:image" content="/cover.png">' + "x".repeat(600_000),
        { headers: { "content-type": "text/html" } },
      ),
    );
    const { getLinkPreview } = await import("./link-preview");

    await expect(
      getLinkPreview("https://external.example/post"),
    ).resolves.toMatchObject({
      image: "https://external.example/cover.png",
      icon: "https://external.example/favicon.ico",
    });
  });

  it("infers an allowed image type from magic bytes when Content-Type is missing or generic", async () => {
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x58,
    ]);
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
    ]);
    remote.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    remote.fetch
      .mockResolvedValueOnce(new Response(webp))
      .mockResolvedValueOnce(
        new Response(png, {
          headers: { "content-type": "application/octet-stream" },
        }),
      );
    const { fetchLinkPreviewImage } = await import("./link-preview");

    await expect(
      fetchLinkPreviewImage("https://external.example/cover.webp"),
    ).resolves.toMatchObject({
      contentType: "image/webp",
    });
    await expect(
      fetchLinkPreviewImage("https://external.example/cover.png"),
    ).resolves.toMatchObject({
      contentType: "image/png",
    });
  });

  it("rejects non-image payloads even when Content-Type is omitted or explicit", async () => {
    remote.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    remote.fetch
      .mockResolvedValueOnce(new Response("<svg></svg>"))
      .mockResolvedValueOnce(
        new Response("<svg></svg>", {
          headers: { "content-type": "image/svg+xml" },
        }),
      );
    const { fetchLinkPreviewImage } = await import("./link-preview");

    await expect(
      fetchLinkPreviewImage("https://external.example/missing-header.webp"),
    ).rejects.toThrow("Link preview returned an unsupported image type");
    await expect(
      fetchLinkPreviewImage("https://external.example/vector.svg"),
    ).rejects.toThrow("Link preview returned an unsupported image type");
  });

  it("caches failed metadata lookups with a shorter lifetime and shares one timeout across redirects", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    remote.lookup
      .mockResolvedValueOnce([{ address: "8.8.8.8", family: 4 }])
      .mockResolvedValueOnce([{ address: "1.1.1.1", family: 4 }]);
    remote.fetch
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://redirect.example/post" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));

    const { getLinkPreview } = await import("./link-preview");
    await expect(
      getLinkPreview("https://external.example/blocked"),
    ).resolves.toMatchObject({ title: "external.example" });

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(2_500);
    expect(remote.fetch.mock.calls[0]?.[1]?.signal).toBe(
      remote.fetch.mock.calls[1]?.[1]?.signal,
    );
    expect(cacheLife).toHaveBeenNthCalledWith(1, {
      stale: 30,
      revalidate: 24 * 60 * 60,
      expire: 24 * 60 * 60 * 7,
    });
    expect(cacheLife).toHaveBeenNthCalledWith(2, {
      stale: 30,
      revalidate: 10 * 60,
      expire: 60 * 60,
    });
  });

  it("keeps the full cache lifetime when metadata lookup succeeds", async () => {
    remote.lookup.mockResolvedValue([{ address: "8.8.8.8", family: 4 }]);
    remote.fetch.mockResolvedValue(
      new Response("<title>Loaded</title>", {
        headers: { "content-type": "text/html" },
      }),
    );

    const { getLinkPreview } = await import("./link-preview");
    await expect(
      getLinkPreview("https://external.example/ok"),
    ).resolves.toMatchObject({ title: "Loaded" });

    expect(cacheLife).toHaveBeenCalledExactlyOnceWith({
      stale: 30,
      revalidate: 24 * 60 * 60,
      expire: 24 * 60 * 60 * 7,
    });
  });
});
