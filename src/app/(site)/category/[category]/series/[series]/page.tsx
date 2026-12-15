import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategoryNavigation, siteConfig } from "@/config/site";
import { PostListing } from "@/features/post/post-listing";
import {
  getAllPosts,
  getPosts,
  parsePageParam,
  POSTS_PAGE_SIZE,
} from "@/infrastructure/github/posts";
import { routes } from "@/lib/routes";
import { missingPageMetadata } from "@/lib/seo";

type Props = {
  params: Promise<{ category: string; series: string }>;
  searchParams: Promise<{ page?: string }>;
};
function resolveSeries(category: string, slug: string) {
  const navigation = getCategoryNavigation(category);
  const series = navigation?.series.find((item) => item.slug === slug);
  if (!navigation || !series) notFound();
  return { navigation, series };
}
export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const { category, series: slug } = await params;
  const navigation = getCategoryNavigation(category);
  const series = navigation?.series.find((item) => item.slug === slug);
  if (!navigation || !series) return missingPageMetadata;
  const { page: rawPage } = await searchParams;
  const { page, valid } = parsePageParam(rawPage);
  if (!valid) return missingPageMetadata;
  const posts = await getAllPosts({ category, series: slug });
  if (page > 1) {
    const totalPages = Math.max(1, Math.ceil(posts.length / POSTS_PAGE_SIZE));
    if (page > totalPages) return missingPageMetadata;
  }
  const canonical = `${routes.series(category, slug)}${page > 1 ? `?page=${page}` : ""}`;
  const title = `${series.label} · ${navigation.label}`;
  const description =
    series.description ?? `${siteConfig.name}의 ${series.label} 시리즈`;
  return {
    title,
    description,
    alternates: { canonical },
    ...(!posts.length && { robots: { index: false, follow: true } }),
    openGraph: {
      title,
      description,
      url: canonical,
      type: "website",
      siteName: siteConfig.name,
      locale: "ko_KR",
      images: [siteConfig.defaultImage],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [siteConfig.defaultImage],
    },
  };
}
export default async function SeriesPage({ params, searchParams }: Props) {
  const { category, series: slug } = await params;
  const { navigation, series } = resolveSeries(category, slug);
  const { page: rawPage } = await searchParams;
  const { page, valid } = parsePageParam(rawPage);
  if (!valid) notFound();
  const result = await getPosts({
    category,
    series: series.slug,
    page,
  });
  if (page > 1 && !result.posts.length) notFound();
  return (
    <div className="page-shell">
      <nav
        aria-label="현재 위치"
        className="mb-6 text-sm text-muted-foreground"
      >
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href={routes.category(category)}
              className="hover:text-foreground"
            >
              {navigation.label}
            </Link>
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true">/</span>
            <Link
              href={`${routes.category(category)}?tab=series`}
              className="hover:text-foreground"
            >
              시리즈
            </Link>
          </li>
          <li className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true">/</span>
            <span
              aria-current="page"
              className="wrap-break-word text-foreground"
            >
              {series.label}
            </span>
          </li>
        </ol>
      </nav>
      <h1 className="page-title">{series.label}</h1>
      {series.description && (
        <p className="mt-3 text-sm text-muted-foreground">
          {series.description}
        </p>
      )}
      <p className="mb-10 mt-4 text-sm text-muted-foreground">
        {result.totalCount}개의 포스트
      </p>
      <PostListing
        posts={result.posts}
        category={category}
        pagination={{
          page: result.page,
          totalPages: result.totalPages,
          href: { pathname: routes.series(category, slug) },
        }}
      />
    </div>
  );
}
