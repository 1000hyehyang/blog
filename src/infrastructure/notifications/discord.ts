import "server-only";
import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";

const DISCORD_WEBHOOK_URL_PATTERN =
  /^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/;
const MAX_TITLE_LENGTH = 256;
const MAX_PREVIEW_LENGTH = 500;
const REQUEST_TIMEOUT_MS = 5000;
const ACCENT_COLOR = 0xff6b00;
const SECRET_COLOR = 0x6b7280;

export type CommentNotification = {
  postTitle: string;
  postId: string;
  nickname: string;
  body: string;
  secret: boolean;
  isReply: boolean;
};

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function commentLabel(secret: boolean, isReply: boolean) {
  const kind = isReply ? "답글" : "댓글";
  return secret ? `비밀${kind}` : kind;
}

export function buildCommentNotificationPayload(input: CommentNotification) {
  const postUrl = `${siteConfig.url}${routes.post(input.postId)}#comments-title`;
  const title = truncate(
    `${input.nickname.trim() || "방문자"}님이 ${commentLabel(input.secret, input.isReply)}을 달았습니다`,
    MAX_TITLE_LENGTH,
  );
  const preview = truncate(
    input.body.trim() || "(내용 없음)",
    MAX_PREVIEW_LENGTH,
  );
  const postTitle = truncate(
    input.postTitle.trim() || input.postId,
    MAX_TITLE_LENGTH,
  );

  return {
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title,
        url: postUrl,
        color: input.secret ? SECRET_COLOR : ACCENT_COLOR,
        description: preview,
        fields: [
          { name: "게시글", value: postTitle },
          { name: "게시글 링크", value: postUrl },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export async function notifyCommentToDiscord(
  input: CommentNotification,
  webhookUrl = process.env.DISCORD_COMMENT_WEBHOOK_URL?.trim(),
) {
  if (!webhookUrl) return false;
  if (!DISCORD_WEBHOOK_URL_PATTERN.test(webhookUrl)) {
    console.error("[discord] Invalid webhook URL format");
    return false;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify(buildCommentNotificationPayload(input)),
    });
    if (!response.ok) {
      console.error("[discord] Webhook delivery failed", {
        status: response.status,
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[discord] Webhook request failed", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return false;
  }
}
