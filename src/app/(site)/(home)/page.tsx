import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/config/site";
import { HomeHero } from "@/features/home/home-hero";
import { getHomeSectionDelays } from "@/features/home/home-motion";
import { HomeNoticeBanner } from "@/features/home/home-notice-banner";
import { HomeProfile } from "@/features/home/home-profile";
import { ArtGallery } from "@/features/post/art-gallery";
import { FeaturedPosts } from "@/features/post/featured-posts";
import { EmptyState } from "@/features/post/empty-state";
import { PostGrid } from "@/features/post/post-grid";
import {
  getFeaturedPosts,
  getNoticePosts,
  getRecentArtPosts,
  getRecentPosts,
  toPostPreview,
} from "@/features/post/post-queries";
import { getAllPosts } from "@/infrastructure/github/posts";
import { withCommentCounts } from "@/infrastructure/postgres/comment-counts";
import { routes } from "@/lib/routes";
import { buildWebsiteJsonLd, serializeJsonLd } from "@/lib/seo";

const RECENT_POSTS_COUNT = 9;
const RECENT_ART_COUNT = 8;
export const metadata: Metadata = {
  alternates: { canonical: routes.home },
};

export default async function Home() {
  const posts = await getAllPosts();
  const notices = getNoticePosts(posts).map(({ id, title }) => ({ id, title }));
  const publicPostCount = posts.length - notices.length;
  const featured = getFeaturedPosts(posts).map(toPostPreview);
  const enterDelays = getHomeSectionDelays(notices.length > 0);
  const [recent, recentArt] = await Promise.all([
    withCommentCounts(getRecentPosts(posts, RECENT_POSTS_COUNT)),
    siteConfig.showHomeArtGallery
      ? withCommentCounts(getRecentArtPosts(posts, RECENT_ART_COUNT))
      : [],
  ]);
  const eagerImageSource =
    featured[0]?.coverImage.src ||
    recent.find((post) => post.coverImage.src)?.coverImage.src ||
    recentArt
      .map((post) =>
        post.galleryImage?.src ? post.galleryImage : post.coverImage,
      )
      .find((image) => image.src)?.src;

  return (
    <div className="page-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(buildWebsiteJsonLd()),
        }}
      />

      <HomeHero title={siteConfig.title} description={siteConfig.description} />

      <HomeProfile
        name={siteConfig.author.nickname}
        handle={siteConfig.author.name}
        avatar={siteConfig.author.avatar}
        hoverAvatar={siteConfig.author.hoverAvatar}
        bio={siteConfig.author.bio}
        postCount={publicPostCount}
        enterDelayMs={enterDelays.profile}
      />

      <HomeNoticeBanner notices={notices} enterDelayMs={enterDelays.notice} />

      {featured.length > 0 && (
        <div className="section-space">
          <FeaturedPosts
            posts={featured}
            eagerImageSource={eagerImageSource}
            enterDelayMs={enterDelays.featured}
          />
        </div>
      )}

      <section className="section-space" aria-labelledby="recent-title">
        <div className="mb-6 flex items-end justify-between">
          <h2 id="recent-title" className="section-heading">
            최근 포스트
          </h2>
          <Link
            href={routes.posts}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            View all →
          </Link>
        </div>
        {recent.length ? (
          <PostGrid posts={recent} eagerImageSource={eagerImageSource} />
        ) : (
          <EmptyState />
        )}
      </section>

      {recentArt.length > 0 && (
        <section className="section-space" aria-label="최근 Art 갤러리">
          <div className="mb-6 flex items-center justify-between">
            <p className="section-label">Gallery</p>
            <Link
              href={routes.category("art")}
              className="text-sm text-muted-foreground hover:text-foreground"
            >
              View all →
            </Link>
          </div>
          <ArtGallery posts={recentArt} eagerImageSource={eagerImageSource} />
        </section>
      )}
    </div>
  );
}
