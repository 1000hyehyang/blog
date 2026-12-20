import type { Metadata } from "next";

import { getCategoryNavigation, siteConfig } from "@/config/site";
import type { Post, PostSummary } from "@/domain/post";
import { resolvePostModifiedAt, resolvePostPublishedAt } from "@/lib/content";
import { routes } from "@/lib/routes";

export const missingPageMetadata: Metadata = {
  title: "페이지를 찾을 수 없습니다",
  robots: { index: false, follow: false },
  openGraph: null,
  twitter: null,
};

export function absoluteUrl(path: string) {
  return path === "/"
    ? siteConfig.url
    : new URL(path, `${siteConfig.url}/`).href;
}

function getCoverImage(post: PostSummary) {
  return post.coverImage.src ? post.coverImage : post.galleryImage;
}

export function getSocialImage(post: PostSummary) {
  const image = getCoverImage(post);
  if (image?.src)
    return {
      url: absoluteUrl(image.src),
      alt: post.title,
      ...image.dimensions,
    };

  return {
    url: absoluteUrl(siteConfig.defaultImage),
    alt: siteConfig.name,
    width: 1200,
    height: 630,
  };
}

export function buildPostJsonLd(post: Post) {
  const image = getCoverImage(post)?.src;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    url: absoluteUrl(routes.post(post.id)),
    headline: post.title,
    description: post.excerpt || post.title,
    ...(image && { image: absoluteUrl(image) }),
    articleSection: post.category.name,
    datePublished: resolvePostPublishedAt(post),
    dateModified: resolvePostModifiedAt(post),
    keywords: post.tags.join(", "),
    inLanguage: "ko-KR",
    author: {
      "@type": "Person",
      name: siteConfig.author.name,
      url: siteConfig.socialLinks.github,
    },
    publisher: { "@type": "Person", name: siteConfig.author.name },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": absoluteUrl(routes.post(post.id)),
    },
  };
}

export function getPostBreadcrumbs(post: Post) {
  const category = getCategoryNavigation(post.category.slug);
  const publicCategory = category && !category.hidden ? category : undefined;
  const series = publicCategory?.series.find(
    (item) => item.slug === post.series,
  );
  return [
    { name: "홈", href: routes.home },
    ...(publicCategory
      ? [
          {
            name: publicCategory.label,
            href: routes.category(publicCategory.category),
          },
        ]
      : category?.hidden
        ? []
        : [{ name: "모든 글", href: routes.posts }]),
    ...(series
      ? [
          {
            name: series.label,
            href: routes.series(publicCategory!.category, series.slug),
          },
        ]
      : []),
    { name: post.title, href: routes.post(post.id) },
  ];
}

export function buildBreadcrumbJsonLd(items: { name: string; href: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.href),
    })),
  };
}

export function buildWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.name,
    description: siteConfig.description,
    url: siteConfig.url,
    inLanguage: "ko-KR",
    author: {
      "@type": "Person",
      name: siteConfig.author.name,
      url: siteConfig.socialLinks.github,
    },
  };
}

export function serializeJsonLd(value: object) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
