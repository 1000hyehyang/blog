import type { PostSummary } from "@/domain/post";
import { getAllPosts } from "@/infrastructure/github/posts";

import { PostCard } from "./post-card";
import { getRelatedPosts } from "./post-queries";
import { RevealGrid } from "./reveal-grid";

export async function RelatedPosts({ current }: { current: PostSummary }) {
  const { slug, category, series, tags, title } = current;
  const allPosts = await getAllPosts();
  const relatedPosts = await getRelatedPosts(allPosts, {
    slug,
    category,
    series,
    tags,
    title,
  });
  if (!relatedPosts.length) return null;

  return (
    <section
      className="mt-12 border-t pt-8 sm:mt-16 sm:pt-12"
      aria-labelledby="related-posts-title"
    >
      <h2 id="related-posts-title" className="section-heading">
        관련 포스트
      </h2>
      <RevealGrid
        animationKey={relatedPosts.map((post) => post.id).join(":")}
        className="mt-6 grid grid-cols-1 gap-6 sm:mt-8 sm:gap-8 md:grid-cols-3 md:gap-10"
      >
        {relatedPosts.map((post) => (
          <div key={post.id} data-post-card>
            <PostCard
              post={post}
              variant="compact"
              imageLoading={
                post.coverImage.src === current.coverImage.src
                  ? "eager"
                  : undefined
              }
            />
          </div>
        ))}
      </RevealGrid>
    </section>
  );
}
