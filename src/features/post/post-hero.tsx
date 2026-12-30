import Image from "next/image";
import type { ReactNode } from "react";

import { siteConfig } from "@/config/site";
import { PostCoverImage } from "@/features/post/post-cover-image";
import type { PostSummary } from "@/domain/post";
import { formatDate, resolvePostPublishedAt } from "@/lib/content";

const titleClassName =
  "wrap-break-word text-2xl font-semibold leading-snug tracking-tight sm:text-3xl lg:text-4xl";

function shouldShowHeroCover(
  post: Pick<PostSummary, "category" | "coverImage">,
) {
  return post.category.slug !== "art" && Boolean(post.coverImage.src);
}

function PostHeroFrame({
  showCover,
  cover,
  children,
}: {
  showCover: boolean;
  cover?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header
      className={
        showCover
          ? "grid min-h-[260px] grid-cols-1 overflow-hidden rounded-[var(--radius-lg)] bg-muted text-white"
          : "border-b pb-6 sm:pb-8"
      }
    >
      {showCover && (
        <>
          <div aria-hidden className="col-start-1 row-start-1 aspect-[16/10]" />
          {cover}
        </>
      )}

      <div
        className={
          showCover
            ? "relative col-start-1 row-start-1 flex min-w-0 flex-col justify-end p-6 pt-24 sm:p-8 sm:pt-28"
            : undefined
        }
      >
        {children}
      </div>
    </header>
  );
}

export function PostHero({ post }: { post: PostSummary }) {
  const showCover = shouldShowHeroCover(post);

  return (
    <PostHeroFrame
      showCover={showCover}
      cover={
        <div aria-hidden className="relative col-start-1 row-start-1">
          <PostCoverImage
            image={post.coverImage}
            alt=""
            fill
            preload
            loading="eager"
            fetchPriority="high"
            sizes="(max-width: 1024px) 100vw, 760px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/10" />
        </div>
      }
    >
      <p
        className={`mb-3 text-sm font-medium ${showCover ? "text-white/90" : "text-muted-foreground"}`}
      >
        {post.category.name}
      </p>
      <h1 className={titleClassName}>{post.title}</h1>
      <div className="mt-4 flex items-center gap-3 text-xs">
        <Image
          src={siteConfig.author.avatar}
          alt="블로그 프로필"
          width={28}
          height={28}
          className="size-7 shrink-0 rounded-full object-cover"
        />
        <span className="font-medium">{siteConfig.author.nickname}</span>
        <time
          className={showCover ? "text-white/75" : "text-muted-foreground"}
          dateTime={resolvePostPublishedAt(post)}
        >
          {formatDate(resolvePostPublishedAt(post))}
        </time>
      </div>
    </PostHeroFrame>
  );
}

export function PostHeroSkeleton({
  post,
}: {
  post: Pick<PostSummary, "category" | "title" | "coverImage">;
}) {
  const showCover = shouldShowHeroCover(post);
  const placeholder = showCover ? "bg-background/20" : "bg-muted";

  return (
    <PostHeroFrame showCover={showCover}>
      <div className={`mb-3 h-[1lh] w-24 rounded text-sm ${placeholder}`} />
      <div className={`relative ${titleClassName}`}>
        <span className="invisible">{post.title}</span>
        <span
          className={`absolute inset-y-0 left-0 w-4/5 rounded ${placeholder}`}
        />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <div className={`size-7 shrink-0 rounded-full ${placeholder}`} />
        <div className={`h-3 w-9 rounded ${placeholder}`} />
        <div className={`h-3 w-16 rounded ${placeholder}`} />
      </div>
    </PostHeroFrame>
  );
}
