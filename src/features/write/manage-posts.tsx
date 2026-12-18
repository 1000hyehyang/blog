"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Lock, LockOpen, Plus, Trash2 } from "lucide-react";
import {
  readDrafts,
  removeDraft,
  type LocalDraft,
  type DamagedDraft,
  readNewRecoveries,
  removeRecovery,
  newRecoveryHref,
  type NewRecovery,
} from "./local-drafts";
import { DamagedDrafts } from "./damaged-drafts";
import { deletePostRequest, updatePostVisibilityRequest } from "./post-api";
import {
  Alert,
  AlertAction,
  AlertContent,
  AlertDescription,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import type { FilePost } from "@/lib/content/post-file";
import { formatNumericDate, resolvePostPublishedAt } from "@/lib/content";
import { siteConfig } from "@/config/site";
import { WriterCheckbox, WriterSelect } from "./writer-controls";
import styles from "./writer.module.css";

type ManageTab = "published" | "private" | "drafts";

type ManagedPost = Pick<
  FilePost,
  | "slug"
  | "title"
  | "category"
  | "published"
  | "createdAt"
  | "publishedAt"
  | "lastEditedAt"
> & { localVersion?: string; sha?: string; recoveryKey?: string };

type VisibilityOverride = {
  previousSha: string;
  published: boolean;
  sha: string;
  publishedAt?: string | null;
};

const MANAGE_PAGE_SIZE = 6;
const MANAGE_TABS: readonly { value: ManageTab; label: string }[] = [
  { value: "published", label: "발행됨" },
  { value: "private", label: "비공개" },
  { value: "drafts", label: "임시 저장" },
];

function resolveInitialTab(value?: string): ManageTab {
  if (value === "private" || value === "drafts") return value;
  return "published";
}

function postTab(post: ManagedPost): ManageTab {
  if (post.localVersion) return "drafts";
  return post.published ? "published" : "private";
}

function postStatusLabel(post: ManagedPost): string {
  if (post.localVersion) return "임시 저장";
  return post.published ? "발행됨" : "비공개";
}

function postDate(post: ManagedPost) {
  return post.published ? resolvePostPublishedAt(post) : post.createdAt;
}

function postKey(post: ManagedPost) {
  return (
    post.recoveryKey ?? `${post.localVersion ? "local" : "stored"}:${post.slug}`
  );
}

function postHref(post: ManagedPost) {
  return post.recoveryKey
    ? newRecoveryHref(post.recoveryKey)
    : `/write?${post.localVersion ? "draft" : "slug"}=${encodeURIComponent(post.slug)}`;
}

function canDeletePost(post: ManagedPost) {
  return Boolean(post.localVersion || post.sha);
}

function canToggleVisibility(post: ManagedPost) {
  return Boolean(!post.localVersion && post.sha);
}

function applyVisibilityOverride(
  post: ManagedPost,
  override?: VisibilityOverride,
): ManagedPost {
  if (!override || override.previousSha !== post.sha) return post;
  return {
    ...post,
    published: override.published,
    sha: override.sha,
    publishedAt: override.publishedAt,
  };
}

function EmptyPostState({ tab }: { tab: ManageTab }) {
  if (tab === "drafts") return <p>임시 저장한 글이 없습니다.</p>;
  if (tab === "private") return <p>비공개 글이 없습니다.</p>;
  return (
    <>
      <h2>아직 발행한 포스트가 없어요</h2>
      <p>새 글을 작성해 보세요.</p>
    </>
  );
}

export function ManagePosts({
  posts,
  initialTab = "published",
  unavailable = false,
}: {
  posts: ManagedPost[];
  initialTab?: string;
  unavailable?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ManageTab>(() =>
    resolveInitialTab(initialTab),
  );
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("latest");
  const [page, setPage] = useState(1);
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const [damaged, setDamaged] = useState<DamagedDraft[]>([]);
  const [recoveries, setRecoveries] = useState<NewRecovery[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [visibilityOverrides, setVisibilityOverrides] = useState<
    Record<string, VisibilityOverride>
  >({});
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      try {
        const [snapshot, recovery] = await Promise.all([
          readDrafts(),
          readNewRecoveries(),
        ]);
        if (!active || current !== generation) return;
        setDrafts(snapshot.drafts);
        setDamaged([...snapshot.damaged, ...recovery.damaged]);
        setRecoveries(recovery.recoveries);
        setError("");
      } catch {
        if (!active || current !== generation) return;
        setError("브라우저의 임시 저장소에 접근하지 못했습니다.");
      }
    }
    refresh();
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("writer-drafts")
        : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("writer-drafts", refresh);
    return () => {
      active = false;
      channel?.close();
      window.removeEventListener("writer-drafts", refresh);
    };
  }, []);

  function selectTab(nextTab: ManageTab) {
    setTab(nextTab);
    setPage(1);
    setSelected([]);
  }

  async function removePost(post: ManagedPost) {
    if (post.recoveryKey && post.localVersion) {
      await removeRecovery(post.recoveryKey, post.localVersion);
      return;
    }
    if (post.localVersion) {
      await removeDraft(post.slug, post.localVersion);
      return;
    }
    if (!post.sha) return;
    await deletePostRequest(post.slug, post.sha, "글을 삭제하지 못했습니다.");
    setRemoved((slugs) => [...slugs, post.slug]);
  }

  async function removePosts(targets: ManagedPost[], message: string) {
    if (!targets.length || !confirm(message)) return;
    setBusy(true);
    setError("");
    try {
      for (const post of targets) {
        await removePost(post);
        setSelected((keys) => keys.filter((key) => key !== postKey(post)));
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "글을 삭제하지 못했습니다.",
      );
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  async function togglePostVisibility(post: ManagedPost) {
    if (!post.sha || post.localVersion) return;
    const nextPublished = !post.published;
    const message = nextPublished
      ? "이 글을 다시 공개할까요?"
      : "이 글을 비공개로 전환할까요?";
    if (!confirm(message)) return;
    setBusy(true);
    setError("");
    try {
      const updated = await updatePostVisibilityRequest(
        post.slug,
        post.sha,
        nextPublished,
      );
      const originalPost = posts.find((item) => item.slug === post.slug);
      const baseSha = originalPost?.sha ?? post.sha;
      setVisibilityOverrides((currentOverrides) => ({
        ...currentOverrides,
        [post.slug]: {
          previousSha: baseSha,
          published: updated.post.published,
          sha: updated.sha,
          publishedAt: updated.post.publishedAt,
        },
      }));
      setSelected((keys) => keys.filter((key) => key !== postKey(post)));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : nextPublished
            ? "글을 공개로 전환하지 못했습니다."
            : "글을 비공개로 전환하지 못했습니다.",
      );
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  const removedSlugs = new Set(removed);
  const selectedKeys = new Set(selected);
  const storedPosts = posts
    .filter((post) => !removedSlugs.has(post.slug))
    .map((post) =>
      applyVisibilityOverride(post, visibilityOverrides[post.slug]),
    );
  const all: ManagedPost[] = [
    ...storedPosts,
    ...drafts.map((draft) => ({
      ...draft.post,
      published: false,
      createdAt: draft.savedAt,
      localVersion: draft.savedAt,
    })),
    ...recoveries.map(({ key, draft }) => ({
      ...draft.post,
      title: draft.post.title || "제목 없음",
      published: false,
      createdAt: draft.savedAt,
      localVersion: draft.savedAt,
      recoveryKey: key,
    })),
  ];
  const filtered = all
    .filter(
      (post) =>
        postTab(post) === tab &&
        (category === "all" || post.category.slug === category),
    )
    .sort((a, b) => {
      const diff = Date.parse(postDate(a)) - Date.parse(postDate(b));
      return (sort === "oldest" ? diff : -diff) || a.slug.localeCompare(b.slug);
    });
  const deletable = filtered.filter(canDeletePost);
  const selectedPosts = deletable.filter((post) =>
    selectedKeys.has(postKey(post)),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / MANAGE_PAGE_SIZE));
  const current = Math.min(page, pages);

  return (
    <section className={styles.management}>
      {unavailable && (
        <Alert variant="warning" role="status" className="mb-6">
          <AlertIcon />
          <AlertContent>
            <AlertDescription>
              서버 글 목록을 불러오지 못했습니다. 임시 저장 글은 계속 관리할 수
              있습니다.
            </AlertDescription>
            <AlertAction>
              <button type="button" onClick={() => router.refresh()}>
                다시 시도
              </button>
            </AlertAction>
          </AlertContent>
        </Alert>
      )}
      <div className={styles.managementHeading}>
        <h1>
          글 관리 <span>{filtered.length}</span>
        </h1>
        <Link className={styles.primary} href="/write">
          <Plus size={17} aria-hidden="true" />
          글쓰기
        </Link>
      </div>
      <div className={styles.managementFilters}>
        <div className={styles.managementTabs} aria-label="글 상태">
          {MANAGE_TABS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => selectTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <WriterSelect
          label="카테고리 필터"
          value={category}
          options={[
            { value: "all", label: "전체 카테고리" },
            ...siteConfig.navigation.map((item) => ({
              value: item.category,
              label: item.label,
            })),
          ]}
          onChange={(value) => {
            setCategory(value);
            setPage(1);
            setSelected([]);
          }}
        />
        <WriterSelect
          label="정렬"
          value={sort}
          options={[
            { value: "latest", label: "최신순" },
            { value: "oldest", label: "오래된순" },
          ]}
          onChange={(value) => {
            setSort(value);
            setPage(1);
          }}
        />
      </div>
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertIcon />
          <AlertContent>
            <AlertTitle>{error}</AlertTitle>
          </AlertContent>
        </Alert>
      )}
      {tab === "drafts" && <DamagedDrafts drafts={damaged} />}
      {filtered.length > 0 && (
        <div className={styles.managementSelection}>
          <WriterCheckbox
            label="전체 선택"
            checked={
              deletable.length > 0 && selectedPosts.length === deletable.length
            }
            indeterminate={
              selectedPosts.length > 0 &&
              selectedPosts.length < deletable.length
            }
            disabled={busy || !deletable.length}
            onChange={(checked) =>
              setSelected(checked ? deletable.map(postKey) : [])
            }
          />
          <button
            type="button"
            disabled={busy || !selectedPosts.length}
            onClick={() =>
              void removePosts(
                selectedPosts,
                `선택한 글 ${selectedPosts.length}개를 삭제할까요?`,
              )
            }
          >
            선택 삭제 ({selectedPosts.length})
          </button>
        </div>
      )}
      <ul className={styles.postList}>
        {filtered
          .slice((current - 1) * MANAGE_PAGE_SIZE, current * MANAGE_PAGE_SIZE)
          .map((post) => {
            const visibilityActionLabel = post.published
              ? "비공개로 전환"
              : "공개로 전환";
            return (
              <li key={postKey(post)}>
                <WriterCheckbox
                  ariaLabel={`${post.title} 선택`}
                  checked={selectedKeys.has(postKey(post))}
                  disabled={busy || !canDeletePost(post)}
                  onChange={(checked) =>
                    setSelected((keys) =>
                      checked
                        ? [...keys, postKey(post)]
                        : keys.filter((key) => key !== postKey(post)),
                    )
                  }
                />
                <div className={styles.postSummary}>
                  <div className={styles.postMeta}>
                    <span>{postStatusLabel(post)}</span>
                    {post.category.name}
                    <span>·</span>
                    <time dateTime={postDate(post)}>
                      {formatNumericDate(postDate(post))}
                    </time>
                  </div>
                  <Link href={postHref(post)} className={styles.postTitle}>
                    {post.title}
                  </Link>
                </div>
                <div className={styles.postActions}>
                  {canToggleVisibility(post) && (
                    <button
                      type="button"
                      aria-label={`${post.title} ${visibilityActionLabel}`}
                      title={visibilityActionLabel}
                      className={styles.postAction}
                      disabled={busy}
                      onClick={() => void togglePostVisibility(post)}
                    >
                      {post.published ? (
                        <Lock size={17} aria-hidden="true" />
                      ) : (
                        <LockOpen size={17} aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`${post.title}${post.localVersion ? " 임시 저장" : ""} 삭제`}
                    title="삭제"
                    className={styles.postAction}
                    disabled={busy || !canDeletePost(post)}
                    onClick={() =>
                      void removePosts(
                        [post],
                        post.localVersion
                          ? "임시 저장한 글을 삭제할까요?"
                          : "이 글을 삭제할까요?",
                      )
                    }
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
      </ul>
      {!filtered.length && (
        <div className={styles.emptyState}>
          <EmptyPostState tab={tab} />
        </div>
      )}
      <Pagination
        totalPages={pages}
        page={current}
        onPageChange={setPage}
        aria-label="글 목록 페이지"
        className={styles.pagination}
      />
    </section>
  );
}
