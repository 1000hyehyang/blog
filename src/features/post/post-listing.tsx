import {
  Pagination,
  type PaginationLinkBase,
} from "@/components/ui/pagination";
import type { PostSummary } from "@/domain/post";
import { ArtGallery } from "./art-gallery";
import { EmptyState } from "./empty-state";
import { PostGrid } from "./post-grid";

export function PostListing({
  posts,
  category,
  pagination,
}: {
  posts: PostSummary[];
  category: string;
  pagination?: {
    page: number;
    totalPages: number;
    href: PaginationLinkBase;
  };
}) {
  const eagerImageSource = posts
    .map((post) =>
      category === "art"
        ? post.galleryImage?.src
          ? post.galleryImage
          : post.coverImage
        : post.coverImage,
    )
    .find((image) => image.src)?.src;
  return (
    <>
      {posts.length ? (
        category === "art" ? (
          <ArtGallery posts={posts} eagerImageSource={eagerImageSource} />
        ) : (
          <PostGrid posts={posts} eagerImageSource={eagerImageSource} />
        )
      ) : (
        <EmptyState />
      )}
      {pagination && pagination.totalPages > 1 && (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          href={pagination.href}
          aria-label="포스트 페이지"
          className="mt-14"
        />
      )}
    </>
  );
}
