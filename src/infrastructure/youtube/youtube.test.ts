import { afterEach, expect, it, vi } from "vitest";
import { getYouTubeMetadata } from "./youtube";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("bounds streamed metadata and keeps upstream content out of logs", async () => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  const cancel = vi.fn();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(300_000));
    },
    cancel,
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(stream))
      .mockResolvedValueOnce(new Response("sensitive response"))
      .mockResolvedValueOnce(Response.json({ title: "  테스트  영상  " })),
  );
  const id = "s_91Rtt1iqU";
  expect(await getYouTubeMetadata(id)).toBeNull();
  expect(cancel).toHaveBeenCalledOnce();
  expect(await getYouTubeMetadata(id)).toBeNull();
  expect(await getYouTubeMetadata(id)).toEqual({ title: "테스트 영상" });
  expect(log.mock.calls).toEqual([
    ["[youtube] Failed to load metadata."],
    ["[youtube] Invalid metadata response."],
  ]);
});
