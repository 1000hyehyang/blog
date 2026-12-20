import { LockKeyhole, MessageCircle, UserRound } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import {
  Alert,
  AlertContent,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { siteConfig } from "@/config/site";
import type { Comment, CommentAccess } from "@/domain/discussion";
import { Face } from "./avatar";
import { CommentForm, type Controls, type EditDraft } from "./comment-form";
import { PasswordPrompt, type Prompt } from "./password-prompt";
import styles from "./discussion.module.css";

function relativeTime(date: string, now: number) {
  const seconds = Math.floor((now - Date.parse(date)) / 1000);
  for (const [unit, size] of [
    ["년", 31536000],
    ["개월", 2592000],
    ["일", 86400],
    ["시간", 3600],
    ["분", 60],
  ] as const) {
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit} 전`;
  }
  return "방금 전";
}

type Props = Controls & {
  comment: Comment;
  replyCount?: number;
  revealedBody?: string;
  onRevealReplies?: (replies: Record<string, string>) => void;
  now: number;
};

export function CommentItem({
  comment,
  replyCount,
  revealedBody,
  onRevealReplies,
  now,
  ...controls
}: Props) {
  const [replying, setReplying] = useState(false);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [editor, setEditor] = useState<EditDraft | null>(null);
  const [opened, setOpened] = useState<{
    comment: Comment;
    access: CommentAccess;
  } | null>(null);
  const [error, setError] = useState("");
  const revealed = opened?.comment === comment ? opened.access : null;
  const bodyText = revealed?.body ?? revealedBody ?? comment.body;
  const locked = comment.secret && bodyText === null;
  const canReply = replyCount !== undefined && !locked;
  const canReveal = locked && (!comment.admin || comment.parentId !== null);
  const canManage = !comment.admin || controls.admin;
  const hasActions = canReply || canReveal || canManage;

  function edit(anchor: HTMLElement) {
    if (controls.admin && comment.admin) {
      setEditor({ body: comment.body ?? "", secret: comment.secret });
    } else if (
      revealed?.editToken &&
      revealed.editToken.expiresAt > Date.now()
    ) {
      setEditor(revealed);
    } else {
      setPrompt({ action: "edit", anchor });
    }
  }

  async function confirm(password: string) {
    if (prompt?.action === "delete") {
      await controls.submit({ action: "delete", id: comment.id, password });
      return;
    }
    const access = await controls.submit({
      action: "reveal",
      id: comment.id,
      password,
    });
    if (!access)
      throw new Error("댓글을 불러오지 못했어요. 다시 시도해 주세요.");
    if (prompt?.action === "edit") setEditor(access);
    else {
      setOpened({ comment, access });
      if (access.replies) onRevealReplies?.(access.replies);
    }
  }

  async function remove(anchor: HTMLElement) {
    if (!controls.admin) return setPrompt({ action: "delete", anchor });
    setError("");
    try {
      await controls.submit({ action: "delete", id: comment.id });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "댓글을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    }
  }
  return (
    <article className={styles.comment}>
      <div className={styles.portrait}>
        {comment.admin ? (
          <Image
            src={siteConfig.author.avatar}
            alt=""
            width={44}
            height={44}
            className={styles.adminAvatar}
          />
        ) : comment.avatar ? (
          <Face avatar={comment.avatar} />
        ) : (
          <UserRound size={20} />
        )}
      </div>
      <div className="min-w-0">
        {!comment.deleted && (
          <div className={styles.meta}>
            <span className={styles.author}>
              <strong>{comment.nickname}</strong>
              {comment.admin && <span className={styles.badge}>MASTER</span>}
            </span>
            <span className={styles.timestamp}>
              <time
                dateTime={comment.createdAt}
                title={new Date(comment.createdAt).toLocaleString("ko-KR")}
              >
                {relativeTime(comment.createdAt, now)}
              </time>
              {comment.edited && <span>수정됨</span>}
            </span>
          </div>
        )}
        {editor && !comment.deleted ? (
          <CommentForm
            mode="edit"
            id={comment.id}
            access={editor}
            reauthorize={(anchor) => setPrompt({ action: "edit", anchor })}
            close={() => setEditor(null)}
            {...controls}
          />
        ) : (
          <div className={styles.bubble}>
            {comment.secret && (
              <LockKeyhole
                className="mr-1.5 inline-block align-[-1px] text-muted-foreground"
                aria-label="비밀댓글"
                size={15}
              />
            )}
            {comment.deleted
              ? "삭제된 댓글입니다."
              : locked
                ? "비밀댓글입니다."
                : bodyText}
          </div>
        )}
        {!comment.deleted && !editor && hasActions && (
          <div className={styles.actions}>
            {canReply && (
              <button
                disabled={controls.busy}
                aria-expanded={replying}
                onClick={() => setReplying(!replying)}
              >
                <MessageCircle size={15} fill="currentColor" strokeWidth={0} />
                댓글쓰기<span>{replyCount}</span>
              </button>
            )}
            {canReveal && (
              <button
                disabled={controls.busy}
                aria-haspopup="dialog"
                onClick={(event) =>
                  setPrompt({ action: "reveal", anchor: event.currentTarget })
                }
              >
                열람
              </button>
            )}
            {canManage && (
              <>
                <button
                  disabled={controls.busy}
                  aria-haspopup={
                    revealed?.editToken || (controls.admin && comment.admin)
                      ? undefined
                      : "dialog"
                  }
                  onClick={(event) => edit(event.currentTarget)}
                >
                  수정
                </button>
                <button
                  disabled={controls.busy}
                  aria-haspopup={controls.admin ? undefined : "dialog"}
                  onClick={(event) => remove(event.currentTarget)}
                >
                  삭제
                </button>
              </>
            )}
          </div>
        )}
        {error && (
          <Alert variant="destructive" className="mt-2">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>{error}</AlertTitle>
            </AlertContent>
          </Alert>
        )}
      </div>
      {prompt && !comment.deleted && (
        <PasswordPrompt
          key={prompt.action}
          {...prompt}
          busy={controls.busy}
          confirm={confirm}
          close={() =>
            setPrompt((current) => (current === prompt ? null : current))
          }
        />
      )}
      {replying && !comment.deleted && (
        <div className={styles.inlineForm}>
          <CommentForm
            mode="reply"
            id={comment.id}
            defaultSecret={comment.secret}
            parentToken={revealed?.editToken}
            close={() => setReplying(false)}
            {...controls}
          />
        </div>
      )}
    </article>
  );
}
