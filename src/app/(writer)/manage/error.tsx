"use client";

import ContentError from "@/components/layout/content-error";
import { WriterHeader } from "@/features/write/writer-header";
import styles from "@/features/write/writer.module.css";

export default function ManageError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <div className={styles.writer}>
      <WriterHeader />
      <ContentError
        reset={reset}
        title="글 목록을 불러오지 못했습니다"
        description="잠시 후 다시 시도해 주세요."
      />
    </div>
  );
}
