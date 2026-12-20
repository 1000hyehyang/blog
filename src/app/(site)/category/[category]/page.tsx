import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  getPublicCategories,
  getPublicCategory,
  siteConfig,
} from "@/config/site";
import { PostListing } from "@/features/post/post-listing";
import { SeriesGrid } from "@/features/post/series-grid";
import { summarizeSeries } from "@/features/post/post-queries";
import {
  getAllPosts,
  getPosts,
  parsePageParam,
  POSTS_PAGE_SIZE,
} from "@/infrastructure/github/posts";
import { routes } from "@/lib/routes";
import { missingPageMetadata } from "@/lib/seo";

type CategoryPageProps = {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ page?: string; tab?: string }>;
};

export function generateStaticParams() {
  return getPublicCategories().map((item) => ({ category: item.category }));
}

export async function generateMetadata({
  params,
  searchParams,
}: CategoryPageProps): Promise<Metadata> {
  const { category } = await params;
  const navigation = getPublicCategory(category);
  if (!navigation) return missingPageMetadata;
  const { page: rawPage } = await searchParams;
  const { page, valid } = parsePageParam(rawPage);
  if (!valid) return missingPageMetadata;
  const posts = await getAllPosts({ category });
  if (page > 1) {
    const totalPages = Math.max(1, Math.ceil(posts.length / POSTS_PAGE_SIZE));
    if (page > totalPages) return missingPageMetadata;
  }
  const canonical = `${routes.category(category)}${page > 1 ? `?page=${page}` : ""}`;

  const description = `${siteConfig.name}의 ${navigation.label} 글 모음. ${navigation.tagline}`;

  return {
    title: `${navigation.label} 카테고리`,
    description,
    alternates: { canonical },
    ...(!posts.length && { robots: { index: false, follow: true } }),
    openGraph: {
      type: "website",
      locale: "ko_KR",
      title: `${navigation.label} 카테고리`,
      description,
      url: canonical,
      images: [siteConfig.defaultImage],
      siteName: siteConfig.name,
    },
    twitter: {
      card: "summary_large_image",
      title: `${navigation.label} 카테고리`,
      description,
      images: [siteConfig.defaultImage],
    },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const { category } = await params;
  const navigation = getPublicCategory(category);
  if (!navigation) notFound();

  const { page: rawPage, tab } = await searchParams;
  const { page, valid } = parsePageParam(rawPage);
  if (!valid) notFound();
  const [result, seriesPosts] = await Promise.all([
    getPosts({ category, page }),
    navigation.series.length ? getAllPosts({ category }) : Promise.resolve([]),
  ]);
  const series = summarizeSeries(seriesPosts, navigation);
  if (page > 1 && !result.posts.length) notFound();

  return (
    <div className="page-shell">
      <h1 className="page-title">{navigation.label}</h1>
      <p className="mb-12 mt-2 text-sm text-muted-foreground">
        {navigation.tagline}
      </p>
      <Tabs
        key={`${category}:${page}:${tab ?? ""}`}
        defaultValue={tab === "series" ? "series" : "all"}
      >
        <TabsList label={`${navigation.label} 글 보기`}>
          <TabsTrigger value="all">전체</TabsTrigger>
          <TabsTrigger value="series">시리즈</TabsTrigger>
        </TabsList>
        <TabsContent value="all">
          <PostListing
            posts={result.posts}
            category={category}
            pagination={{
              page: result.page,
              totalPages: result.totalPages,
              href: { pathname: routes.category(category) },
            }}
          />
        </TabsContent>
        <TabsContent value="series">
          <SeriesGrid category={category} series={series} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
