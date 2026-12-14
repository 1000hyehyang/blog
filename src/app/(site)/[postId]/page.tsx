import { extractHeadings } from "@/lib/content/headings";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { GiscusComments } from "@/components/giscus-comments";
import { MarkdownContent } from "@/components/markdown";
import { siteConfig } from "@/config/site";
import { PostDetailReveal } from "@/features/post/post-detail-reveal";
import { PostDetailSkeleton } from "@/features/post/post-detail-skeleton";
import { PostFooter } from "@/features/post/post-footer";
import { PostHero } from "@/features/post/post-hero";
import { PostTableOfContents } from "@/features/post/post-table-of-contents";
import { RelatedPosts } from "@/features/post/related-posts";
import {
  getAllPosts,
  getPostContent,
  getPostSummary,
} from "@/infrastructure/github/posts";
import { resolvePostModifiedAt, resolvePostPublishedAt } from "@/lib/content";
import { getRelatedPosts } from "@/features/post/post-queries";
import { routes } from "@/lib/routes";
import {
  buildBreadcrumbJsonLd,
  buildPostJsonLd,
  getPostBreadcrumbs,
  missingPageMetadata,
  serializeJsonLd,
} from "@/lib/seo";

type PostPageProps = {
  params: Promise<{ postId: string }>;
};

export async function generateMetadata({
  params,
}: PostPageProps): Promise<Metadata> {
  const post = await getPostSummary((await params).postId);
  if (!post?.published) return missingPageMetadata;

  const images = [post.coverImage.src || siteConfig.defaultImage];
  const description = post.excerpt || post.title;

  return {
    title: post.title,
    description,
    keywords: post.tags,
    alternates: { canonical: routes.post(post.id) },
    openGraph: {
      type: "article",
      siteName: siteConfig.name,
      locale: "ko_KR",
      title: post.title,
      description,
      url: routes.post(post.id),
      images,
      publishedTime: resolvePostPublishedAt(post),
      modifiedTime: resolvePostModifiedAt(post),
      authors: [siteConfig.socialLinks.github],
      section: post.category.name,
      tags: post.tags,
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description,
      images,
    },
  };
}

export default async function PostPage({ params }: PostPageProps) {
  const postId = (await params).postId;
  const post = await getPostSummary(postId);
  if (!post?.published) notFound();

  return (
    <Suspense fallback={<PostDetailSkeleton post={post} />}>
      <PostDetail postId={postId} />
    </Suspense>
  );
}

async function PostDetail({ postId }: { postId: string }) {
  const post = await getPostContent(postId);
  if (!post || !post.published) notFound();
  const posts = await getAllPosts();
  const { slug, category, tags, title } = post;
  const relatedPosts = await getRelatedPosts(posts, {
    slug,
    category,
    tags,
    title,
  });
  const headings = extractHeadings(post.body);
  const breadcrumbs = getPostBreadcrumbs(post);

  return (
    <article className="page-shell page-shell--detail">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildPostJsonLd(post)),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildBreadcrumbJsonLd(breadcrumbs)),
        }}
      />

      <PostDetailReveal>
        <div className="mx-auto grid max-w-[var(--container-width)] lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-20">
          <div className="min-w-0">
            <div data-reveal="mount">
              <PostHero post={post} />
            </div>

            <div data-reveal="scroll" className="mt-10">
              {post.body ? (
                <MarkdownContent source={post.body} />
              ) : (
                <p className="text-sm text-tertiary">본문이 없습니다.</p>
              )}
              <PostFooter post={post} />
            </div>

            <section
              data-reveal="scroll"
              className="mt-10 border-t pt-12"
              aria-labelledby="comments-title"
            >
              <h2
                id="comments-title"
                className="text-xl font-semibold tracking-tight sm:text-2xl"
              >
                Comments.
              </h2>
              <div className="mt-6">
                <GiscusComments postId={post.id} />
              </div>
            </section>

            <RelatedPosts
              posts={relatedPosts}
              embedded
              eagerImageSource={post.coverImage.src}
            />
          </div>

          <div data-reveal="mount">
            <PostTableOfContents headings={headings} />
          </div>
        </div>
      </PostDetailReveal>
    </article>
  );
}
