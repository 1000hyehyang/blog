"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertContent,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import type {
  Comment,
  CommentAccess,
  Discussion,
  DiscussionAction,
} from "@/domain/discussion";
import { CommentForm, type Controls } from "./comment-form";
import { CommentItem } from "./comment-item";
import { DiscussionFormSkeleton } from "./discussion-skeleton";
import { LikeButton } from "./like-button";
import styles from "./discussion.module.css";

function groupThreads(comments: Comment[]) {
  const threads: { root: Comment; replies: Comment[] }[] = [];
  const replies = new Map<string, Comment[]>();
  for (const comment of comments) {
    if (comment.parentId) replies.get(comment.parentId)?.push(comment);
    else {
      const list: Comment[] = [];
      replies.set(comment.id, list);
      threads.push({ root: comment, replies: list });
    }
  }
  return threads;
}

function CommentThread({
  root,
  replies,
  now,
  ...controls
}: Controls & { root: Comment; replies: Comment[]; now: number }) {
  const [revealed, setRevealed] = useState<{
    root: Comment;
    bodies: Record<string, string>;
  } | null>(null);
  const revealedBodies = revealed?.root === root ? revealed.bodies : undefined;

  return (
    <li className={styles.thread}>
      <CommentItem
        comment={root}
        replyCount={replies.length}
        onRevealReplies={(bodies) => setRevealed({ root, bodies })}
        now={now}
        {...controls}
      />
      {replies.length > 0 && (
        <ol className={styles.replies}>
          {replies.map((reply) => (
            <li key={reply.id}>
              <CommentItem
                comment={reply}
                revealedBody={revealedBodies?.[reply.id]}
                now={now}
                {...controls}
              />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export function PostDiscussion({ postId }: { postId: string }) {
  const section = useRef<HTMLElement>(null);
  const [data, setData] = useState<Discussion | null>(null);
  const page = data?.page ?? 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const endpoint = `/api/posts/${encodeURIComponent(postId)}/discussion`;
  const [retry, setRetry] = useState(0);

  const hasComments = Boolean(data?.comments.length);

  useEffect(() => {
    const controller = new AbortController();
    const element = section.current;

    const loadDiscussion = () => {
      fetch(endpoint, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const result = await response.json().catch(() => null);
          if (!response.ok) {
            setErrorStatus(response.status);
            throw new Error(
              result?.message ||
                "잠시 연결이 불안정해요. 조금 뒤 다시 시도해 주세요.",
            );
          }
          setErrorStatus(null);
          setData(result);
          setNow(Date.now());
        })
        .catch((error) => {
          if (!controller.signal.aborted)
            setError(
              error instanceof Error
                ? error.message
                : "잠시 연결이 불안정해요. 조금 뒤 다시 시도해 주세요.",
            );
        });
    };

    if (retry > 0 || !element || typeof IntersectionObserver === "undefined") {
      loadDiscussion();
      return () => controller.abort();
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        loadDiscussion();
      },
      { rootMargin: "500px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [endpoint, retry]);

  useEffect(() => {
    if (!hasComments) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [hasComments]);

  async function update(
    action?: DiscussionAction,
    target = page,
  ): Promise<CommentAccess | undefined> {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `${endpoint}?page=${target}`,
        action
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(action),
            }
          : { cache: "no-store" },
      );
      const result = await response.json();
      if (!response.ok) {
        if (result.code === "POST_UNAVAILABLE") {
          setData(null);
          setErrorStatus(response.status);
          setError(result.message);
        }
        throw new Error(result.message);
      }
      if (action?.action === "reveal") return result;
      setData(result);
      setNow(Date.now());
    } finally {
      setBusy(false);
    }
  }

  async function navigate(target: number) {
    try {
      await update(undefined, target);
      section.current?.scrollIntoView({ block: "start" });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "잠시 문제가 생겼어요. 다시 시도해 주세요.",
      );
    }
  }

  async function setLike(liked: boolean) {
    try {
      await update({ action: "like", liked });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "좋아요를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    }
  }

  const controls = { admin: Boolean(data?.admin), busy, submit: update };
  return (
    <section
      ref={section}
      data-reveal="scroll"
      className={styles.discussion}
      aria-labelledby="comments-title"
    >
      <div className="mb-6 flex items-center justify-between gap-2">
        <h2
          id="comments-title"
          className="text-xl font-semibold tracking-tight sm:text-2xl"
        >
          Comments.
          {data && (
            <span className="ml-2 text-lg font-medium text-muted-foreground sm:text-xl">
              {data.count}
            </span>
          )}
        </h2>
        {!data && !error && (
          <div
            aria-hidden="true"
            className="h-8 w-12 animate-pulse rounded-full bg-muted"
          />
        )}
        {data && (
          <LikeButton
            liked={data.liked}
            count={data.likes}
            disabled={busy}
            onChange={setLike}
          />
        )}
      </div>
      {!data && error && (
        <div className="py-12 text-center" role="alert">
          <p className="section-label">{errorStatus ?? "ERROR"}</p>
          <p className="mt-3 text-lg font-semibold tracking-tight">
            {errorStatus === 404
              ? "페이지를 찾을 수 없습니다"
              : "댓글을 불러오지 못했습니다"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          <button
            type="button"
            className="mt-6 inline-flex rounded-full border border-border px-5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            onClick={() => {
              setError("");
              setErrorStatus(null);
              setRetry((value) => value + 1);
            }}
          >
            다시 시도
          </button>
        </div>
      )}
      {data && error && (
        <Alert variant="destructive" className="mb-4">
          <AlertIcon />
          <AlertContent>
            <AlertTitle>{error}</AlertTitle>
          </AlertContent>
        </Alert>
      )}
      {!data && !error && <DiscussionFormSkeleton />}
      {data && (
        <>
          <CommentForm mode="create" {...controls} />
          <ol>
            {groupThreads(data.comments).map(({ root, replies }) => (
              <CommentThread
                key={root.id}
                root={root}
                replies={replies}
                now={now}
                {...controls}
              />
            ))}
          </ol>
          {(data.pages > 1 || page > 1) && (
            <Pagination
              totalPages={data.pages}
              page={page}
              disabled={busy}
              onPageChange={navigate}
              aria-label="댓글 페이지"
              className="mt-7"
            />
          )}
        </>
      )}
    </section>
  );
}
