import type { PostSummary, PostPreview } from "@/domain/post";
import type { BlogCategory, BlogSeries } from "@/config/categories";
import { resolvePostModifiedAt } from "@/lib/content";
import { compareFeaturedPosts } from "@/domain/pinned-posts";

import { rankRelatedPosts } from "./related-post-ranking";

export type SeriesSummary = BlogSeries & {
  postCount: number;
  coverImage: PostSummary["coverImage"];
  updatedAt: string | null;
};

export function summarizeSeries(
  posts: PostSummary[],
  category: BlogCategory,
): SeriesSummary[] {
  const series = new Map<string, SeriesSummary>(
    category.series.map((item) => [
      item.slug,
      { ...item, postCount: 0, coverImage: { src: "" }, updatedAt: null },
    ]),
  );
  for (const post of posts) {
    if (
      !post.published ||
      post.category.slug !== category.category ||
      !post.series
    )
      continue;
    const summary = series.get(post.series);
    if (!summary) continue;
    summary.postCount++;
    if (!summary.coverImage.src && post.coverImage.src)
      summary.coverImage = post.coverImage;
    const updatedAt = resolvePostModifiedAt(post);
    if (
      !summary.updatedAt ||
      Date.parse(updatedAt) > Date.parse(summary.updatedAt)
    )
      summary.updatedAt = updatedAt;
  }
  return [...series.values()];
}

export function getFeaturedPosts(posts: PostSummary[]) {
  return posts.filter((post) => post.featured).sort(compareFeaturedPosts);
}

export function toPostPreview(post: PostSummary): PostPreview {
  return {
    id: post.id,
    tags: post.tags,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    coverImage: post.coverImage,
    category: post.category,
    createdAt: post.createdAt,
    publishedAt: post.publishedAt,
  };
}

export function getRecentPosts(
  posts: PostSummary[],
  limit: number,
  excludedCategory = "art",
) {
  return posts
    .filter((post) => post.category.slug !== excludedCategory)
    .slice(0, limit);
}

export function getRecentArtPosts(posts: PostSummary[], limit: number) {
  return posts.filter((post) => post.category.slug === "art").slice(0, limit);
}

export async function getRelatedPosts(
  posts: PostSummary[],
  current: Pick<PostSummary, "slug" | "category" | "tags" | "title">,
  limit = 3,
): Promise<PostSummary[]> {
  "use cache";
  return rankRelatedPosts(posts, current, { limit });
}
