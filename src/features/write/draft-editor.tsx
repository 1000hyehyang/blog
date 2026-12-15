"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { useHydrated } from "@/lib/react/use-hydrated";
import { PostEditor } from "./post-editor";
import { readDraft, type LocalDraft } from "./local-drafts";
import { WriterHeader } from "./writer-header";
import { WriteSkeleton } from "./writer-skeleton";
import styles from "./writer.module.css";
import type { PinnedPost } from "@/domain/pinned-posts";

type Props = { id: string; writable: boolean; pinned: PinnedPost[] | null };
export function DraftEditor(props: Props) {
  const hydrated = useHydrated();
  return hydrated ? (
    <LoadedDraftEditor key={props.id} {...props} />
  ) : (
    <WriteSkeleton />
  );
}
function LoadedDraftEditor({ id, writable, pinned }: Props) {
  const [draft, setDraft] = useState<LocalDraft | null>();
  useEffect(() => {
    let active = true;
    readDraft(id).then(
      (value) => {
        if (active) setDraft(value);
      },
      () => {
        if (active) setDraft(null);
      },
    );
    return () => {
      active = false;
    };
  }, [id]);
  if (draft === undefined) return <WriteSkeleton />;
  if (!draft)
    return (
      <div className={styles.writer}>
        <WriterHeader />
        <section className={styles.management}>
          <Alert variant="destructive">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>임시 저장한 글을 불러오지 못했습니다</AlertTitle>
              <AlertDescription>
                목록에서 다른 글을 다시 선택해 주세요.
              </AlertDescription>
              <AlertAction>
                <Link
                  href="/manage?tab=drafts"
                  className="text-xs font-medium text-foreground underline underline-offset-4"
                >
                  임시 저장 목록으로 이동
                </Link>
              </AlertAction>
            </AlertContent>
          </Alert>
        </section>
      </div>
    );
  return (
    <>
      {pinned === null && (
        <div className="mx-auto w-[min(calc(100%-3rem),var(--content-width))] pt-6">
          <Alert variant="warning">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>최신 고정 목록을 불러오지 못했습니다</AlertTitle>
              <AlertDescription>
                본문 편집과 임시 저장은 가능합니다. 발행하려면 연결 복구 후 다시
                열어 주세요.
              </AlertDescription>
            </AlertContent>
          </Alert>
        </div>
      )}
      <PostEditor
        initial={draft.post}
        initialSha={draft.sha}
        writable={writable && pinned !== null}
        pinned={pinned ?? draft.pinned}
        draft={draft}
      />
    </>
  );
}
