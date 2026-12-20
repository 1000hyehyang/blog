import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Pagination } from "@/components/ui/pagination";
import { NOTICE_CATEGORY_SLUG } from "@/config/categories";
import { siteConfig } from "@/config/site";
import { EmptyState } from "@/features/post/empty-state";
import { PostGrid } from "@/features/post/post-grid";
import {
  getAllPosts,
  getPosts,
  parsePageParam,
  POSTS_PAGE_SIZE,
} from "@/infrastructure/github/posts";
import { routes } from "@/lib/routes";
import { missingPageMetadata } from "@/lib/seo";

const EXCLUDED_CATEGORIES = [NOTICE_CATEGORY_SLUG] as const;

type PostsPageProps = {
  searchParams: Promise<{ page?: string; sort?: string }>;
};

export async function generateMetadata({
  searchParams,
}: PostsPageProps): Promise<Metadata> {
  const query = await searchParams;
  const { page, valid } = parsePageParam(query.page);
  if (!valid) return missingPageMetadata;
  if (page > 1) {
    const posts = await getAllPosts({
      excludeCategories: EXCLUDED_CATEGORIES,
    });
    const totalPages = Math.max(1, Math.ceil(posts.length / POSTS_PAGE_SIZE));
    if (page > totalPages) return missingPageMetadata;
  }
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (query.sort === "oldest") params.set("sort", "oldest");
  const canonical = `${routes.posts}${params.size ? `?${params}` : ""}`;

  return {
    title: "All Posts",
    description: `${siteConfig.name}의 모든 포스트`,
    alternates: { canonical },
    ...(query.sort === "oldest" && {
      robots: { index: false, follow: true },
    }),
    openGraph: {
      type: "website",
      locale: "ko_KR",
      title: "All Posts",
      description: `${siteConfig.name}의 모든 포스트`,
      url: canonical,
      images: [siteConfig.defaultImage],
      siteName: siteConfig.name,
    },
    twitter: {
      card: "summary_large_image",
      title: "All Posts",
      description: `${siteConfig.name}의 모든 포스트`,
      images: [siteConfig.defaultImage],
    },
  };
}

export default async function PostsPage({ searchParams }: PostsPageProps) {
  const query = await searchParams;
  const sort = query.sort === "oldest" ? "oldest" : "latest";
  const { page, valid } = parsePageParam(query.page);
  if (!valid) notFound();
  const result = await getPosts({
    first: POSTS_PAGE_SIZE,
    page,
    sort,
    excludeCategories: EXCLUDED_CATEGORIES,
  });
  const posts = result.posts;
  if (page > 1 && !posts.length) notFound();

  return (
    <div className="page-shell">
      <div className="mb-12 flex items-end justify-between gap-4">
        <div>
          <h1 className="page-title">All Posts</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {result.totalCount}개의 포스트
          </p>
        </div>
        <div className="flex gap-3 text-xs">
          <Link
            href={`${routes.posts}?sort=latest`}
            className={
              query.sort !== "oldest"
                ? "font-semibold"
                : "text-muted-foreground"
            }
          >
            최신순
          </Link>
          <Link
            href={`${routes.posts}?sort=oldest`}
            className={
              query.sort === "oldest"
                ? "font-semibold"
                : "text-muted-foreground"
            }
          >
            오래된순
          </Link>
        </div>
      </div>
      {posts.length ? (
        <PostGrid
          posts={posts}
          eagerImageSource={
            posts.find((post) => post.coverImage.src)?.coverImage.src
          }
        />
      ) : (
        <EmptyState />
      )}
      {result.totalPages > 1 && (
        <Pagination
          page={result.page}
          totalPages={result.totalPages}
          href={{
            pathname: routes.posts,
            ...(sort === "oldest" && { query: { sort } }),
          }}
          aria-label="포스트 페이지"
          className="mt-14"
        />
      )}
    </div>
  );
}
