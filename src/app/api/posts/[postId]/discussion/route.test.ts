import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { avatarParts } from "@/domain/avatar";
import type { PostSummary } from "@/domain/post";
import { getPostSummary, isPostPublic } from "@/infrastructure/github/posts";
import { notifyCommentToDiscord } from "@/infrastructure/notifications/discord";
import {
  changeComment,
  getDiscussion,
} from "@/infrastructure/postgres/discussion";
import { isWriter, sameOrigin } from "@/lib/writer-auth";
import { POST } from "./route";

const afterCallbacks: Array<() => unknown | Promise<unknown>> = [];

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: vi.fn((callback: () => unknown | Promise<unknown>) => {
      afterCallbacks.push(callback);
    }),
  };
});

vi.mock("@/infrastructure/github/posts", () => ({
  getPostSummary: vi.fn(),
  isPostPublic: vi.fn(),
}));

vi.mock("@/infrastructure/notifications/discord", () => ({
  notifyCommentToDiscord: vi.fn(),
}));

vi.mock("@/infrastructure/postgres/discussion", () => ({
  DiscussionError: class DiscussionError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
  changeComment: vi.fn(),
  getDiscussion: vi.fn(),
  setLike: vi.fn(),
}));

vi.mock("@/lib/writer-auth", () => ({
  createRateLimiter: () => () => true,
  getClientIp: () => "127.0.0.1",
  isWriter: vi.fn(),
  sameOrigin: vi.fn(),
}));

afterEach(() => {
  afterCallbacks.length = 0;
  vi.clearAllMocks();
});

describe("POST /api/posts/[postId]/discussion", () => {
  it("notifies Discord with post.id instead of post.slug when a visitor creates a comment", async () => {
    const post: PostSummary = {
      id: "14",
      slug: "post-c24972e1-d014-4c47-93bc-da83c15b9966",
      title: "테스트 게시글",
      excerpt: "요약",
      category: { name: "Study", slug: "study" },
      coverImage: { src: "" },
      tags: [],
      featured: false,
      published: true,
      createdAt: "2026-01-01T00:00:00Z",
      publishedAt: "2026-01-01T00:00:00Z",
      lastEditedAt: null,
      commentsCount: 0,
      reactionsCount: 0,
    };

    vi.mocked(sameOrigin).mockReturnValue(true);
    vi.mocked(isPostPublic).mockResolvedValue(true);
    vi.mocked(isWriter).mockResolvedValue(false);
    vi.mocked(changeComment).mockResolvedValue(undefined);
    vi.mocked(getPostSummary).mockResolvedValue(post);
    vi.mocked(notifyCommentToDiscord).mockResolvedValue(true);
    vi.mocked(getDiscussion).mockResolvedValue({
      page: 1,
      admin: false,
      likes: 0,
      liked: false,
      count: 1,
      pages: 1,
      comments: [],
    });

    const request = new NextRequest(
      "https://blog.1000hyehyang.me/api/posts/14/discussion",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "create",
          nickname: "방문자",
          parentId: null,
          body: "좋은 글 감사합니다!",
          secret: false,
          password: "password1234",
          avatar: {
            skin: avatarParts.skin[0],
            eyes: avatarParts.eyes[0],
            eyebrows: avatarParts.eyebrows[0],
            hair: avatarParts.hair[0],
            mouth: avatarParts.mouth[0],
            faceItem: avatarParts.faceItem[0],
            hairItem: avatarParts.hairItem[0],
            effects: avatarParts.effects[0],
          },
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ postId: "14" }),
    });

    expect(response.status).toBe(200);
    expect(afterCallbacks).toHaveLength(1);
    await afterCallbacks[0]();

    expect(notifyCommentToDiscord).toHaveBeenCalledWith({
      nickname: "방문자",
      body: "좋은 글 감사합니다!",
      secret: false,
      isReply: false,
      postTitle: "테스트 게시글",
      postId: "14",
    });
  });
});
