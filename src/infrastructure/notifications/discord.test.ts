import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCommentNotificationPayload,
  notifyCommentToDiscord,
} from "./discord";

vi.mock("server-only", () => ({}));

const validWebhook =
  "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_1234567890";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("buildCommentNotificationPayload", () => {
  it("formats regular comment notification with title, preview, post title, and link", () => {
    const payload = buildCommentNotificationPayload({
      postTitle: "Next.js 블로그 개발기",
      postId: "article-id",
      nickname: "천혜향",
      body: "잘 읽고 갑니다!",
      secret: false,
      isReply: false,
    });

    expect(payload.allowed_mentions).toEqual({ parse: [] });
    expect(payload.embeds[0]).toMatchObject({
      title: "천혜향님이 댓글을 달았습니다",
      description: "잘 읽고 갑니다!",
      color: 0xff6b00,
      fields: [
        { name: "게시글", value: "Next.js 블로그 개발기" },
        {
          name: "게시글 링크",
          value: expect.stringMatching(/\/article-id#comments-title$/),
        },
      ],
    });
    expect(payload.embeds[0].url).toBe(payload.embeds[0].fields[1].value);
  });

  it("formats secret reply title and truncates long previews", () => {
    const payload = buildCommentNotificationPayload({
      postTitle: "비밀 질문 글",
      postId: "secret-post-id",
      nickname: "고양이",
      body: `@everyone ${"가".repeat(600)}`,
      secret: true,
      isReply: true,
    });

    expect(payload.embeds[0].title).toBe("고양이님이 비밀답글을 달았습니다");
    expect(payload.embeds[0].color).toBe(0x6b7280);
    expect(payload.embeds[0].description.length).toBe(500);
    expect(payload.embeds[0].description.endsWith("…")).toBe(true);
  });
});

describe("notifyCommentToDiscord", () => {
  it("skips silently when webhook URL is not configured", async () => {
    vi.stubEnv("DISCORD_COMMENT_WEBHOOK_URL", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(
      await notifyCommentToDiscord({
        postTitle: "테스트 글",
        postId: "test-post-id",
        nickname: "방문자",
        body: "안녕하세요",
        secret: false,
        isReply: false,
      }),
    ).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects non-Discord webhook URLs without sending a request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      await notifyCommentToDiscord(
        {
          postTitle: "테스트 글",
          postId: "test-post-id",
          nickname: "방문자",
          body: "안녕하세요",
          secret: false,
          isReply: false,
        },
        "https://evil.example/webhook",
      ),
    ).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledOnce();
  });

  it("delivers payload to a valid Discord webhook URL", async () => {
    vi.stubEnv("DISCORD_COMMENT_WEBHOOK_URL", validWebhook);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));

    const sent = await notifyCommentToDiscord({
      postTitle: "테스트 글",
      postId: "test-post-id",
      nickname: "고양이",
      body: "반갑습니다",
      secret: false,
      isReply: false,
    });

    expect(sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(validWebhook);
    expect(init?.method).toBe("POST");
  });

  it("returns false without throwing when Discord returns an error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("rate limited", { status: 429 }),
    );

    expect(
      await notifyCommentToDiscord(
        {
          postTitle: "테스트 글",
          postId: "test-post-id",
          nickname: "방문자",
          body: "내용",
          secret: false,
          isReply: false,
        },
        validWebhook,
      ),
    ).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("[discord] Webhook delivery failed", {
      status: 429,
    });
  });
});
