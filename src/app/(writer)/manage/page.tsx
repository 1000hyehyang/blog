import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isWriter } from "@/lib/writer-auth";
import { getStoredPostsWithSha } from "@/infrastructure/github/post-store";
import { WriterHeader } from "@/features/write/writer-header";
import { ManagePosts } from "@/features/write/manage-posts";
import styles from "@/features/write/writer.module.css";

export const metadata: Metadata = {
  title: "글 관리",
  robots: { index: false, follow: false },
};
export default async function ManagePage({
  searchParams,
}: { searchParams?: Promise<{ tab?: string }> } = {}) {
  const query = await searchParams;
  if (!(await isWriter())) {
    const tabParam =
      query?.tab === "private" || query?.tab === "drafts"
        ? `%3Ftab%3D${query.tab}`
        : "";
    redirect(`/login?next=%2Fmanage${tabParam}`);
  }
  let posts: Awaited<ReturnType<typeof getStoredPostsWithSha>> = [];
  let unavailable = false;
  try {
    posts = await getStoredPostsWithSha();
  } catch {
    unavailable = true;
  }
  return (
    <div className={styles.writer}>
      <WriterHeader />
      <ManagePosts
        unavailable={unavailable}
        initialTab={query?.tab}
        posts={posts.map(
          ({
            post: {
              slug,
              title,
              category,
              published,
              createdAt,
              publishedAt,
              lastEditedAt,
            },
            sha,
          }) => ({
            slug,
            title,
            category,
            published,
            createdAt,
            publishedAt,
            lastEditedAt,
            sha,
          }),
        )}
      />
    </div>
  );
}
