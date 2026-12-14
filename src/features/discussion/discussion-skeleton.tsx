import styles from "./discussion.module.css";

export function DiscussionFormSkeleton({
  animated = true,
}: {
  animated?: boolean;
}) {
  return (
    <div
      role={animated ? "status" : undefined}
      aria-label={animated ? "댓글 불러오는 중" : undefined}
      aria-hidden={animated ? undefined : true}
      className={`${styles.form} ${animated ? "animate-pulse" : ""}`.trim()}
    >
      <div className={styles.identity}>
        <div className={`${styles.avatarButton} ${styles.skeletonAvatar}`} />
        <div className={styles.skeletonInput} />
        <div className={styles.skeletonInput} />
      </div>
      <div className={`${styles.bodyField} ${styles.skeletonBody}`} />
      <div className={styles.formFooter}>
        <div className={styles.skeletonToggle} />
        <div className={styles.formButtons}>
          <div className={styles.skeletonSubmit} />
        </div>
      </div>
    </div>
  );
}

export function DiscussionSectionSkeleton() {
  return (
    <section className={styles.discussion} aria-hidden="true">
      <div className="mb-6 flex items-center justify-between gap-2 text-xl sm:text-2xl">
        <div className="h-[1lh] w-28 rounded bg-muted" />
        <div className="h-[1lh] w-12 rounded-full bg-muted" />
      </div>
      <DiscussionFormSkeleton animated={false} />
    </section>
  );
}
