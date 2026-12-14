"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  Comment,
  CommentAccess,
  Discussion,
  DiscussionAction,
} from "@/domain/discussion";
import { CommentForm } from "./comment-form";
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

export function PostDiscussion({ postId }: { postId: string }) {
  const section = useRef<HTMLElement>(null);
  const [data, setData] = useState<Discussion | null>(null);
  const page = data?.page ?? 1;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const endpoint = `/api/posts/${encodeURIComponent(postId)}/discussion`;
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        fetch(endpoint, { signal: controller.signal, cache: "no-store" })
          .then(async (response) => {
            const result = await response.json();
            if (!response.ok) throw new Error(result.message);
            setData(result);
            setNow(Date.now());
          })
          .catch((error) => {
            if (!controller.signal.aborted)
              setError(
                error instanceof Error
                  ? error.message
                  : "댓글을 불러오지 못했습니다.",
              );
          });
      },
      { rootMargin: "500px" },
    );
    observer.observe(section.current!);
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => {
      observer.disconnect();
      controller.abort();
      window.clearInterval(timer);
    };
  }, [endpoint, retry]);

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
      setError(error instanceof Error ? error.message : "요청에 실패했습니다.");
    }
  }

  async function setLike(liked: boolean) {
    try {
      await update({ action: "like", liked });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "좋아요를 저장하지 못했습니다.",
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
            <span className="ml-2 text-base font-medium text-secondary">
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
        {!data && error && (
          <button
            type="button"
            aria-label="댓글 다시 불러오기"
            title="댓글 다시 불러오기"
            className="grid size-10 place-items-center rounded-full text-secondary hover:bg-muted"
            onClick={() => {
              setError("");
              setRetry((value) => value + 1);
            }}
          >
            <RefreshCw size={16} aria-hidden />
          </button>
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
      {data && error && (
        <p role="alert" className="mb-3 text-sm text-secondary">
          {error}
        </p>
      )}
      {!data && !error && <DiscussionFormSkeleton />}
      {data && (
        <>
          <CommentForm mode="create" {...controls} />
          <ol>
            {groupThreads(data.comments).map(({ root, replies }) => (
              <li key={root.id} className={styles.thread}>
                <CommentItem
                  comment={root}
                  replyCount={replies.length}
                  now={now}
                  {...controls}
                />
                {replies.length > 0 && (
                  <ol className={styles.replies}>
                    {replies.map((reply) => (
                      <li key={reply.id}>
                        <CommentItem comment={reply} now={now} {...controls} />
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>
          {(data.pages > 1 || page > 1) && (
            <nav className={styles.pager} aria-label="댓글 페이지">
              <button
                disabled={busy || page === 1}
                onClick={() => navigate(page - 1)}
              >
                이전
              </button>
              <span>
                {page} / {data.pages}
              </span>
              <button
                disabled={busy || page >= data.pages}
                onClick={() => navigate(page + 1)}
              >
                다음
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
