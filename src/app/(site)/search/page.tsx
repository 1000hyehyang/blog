import type { Metadata } from "next";

import { Pagination } from "@/components/ui/pagination";
import { SearchResults } from "@/features/search/search-results";
import { parsePageParam, searchPosts } from "@/infrastructure/github/posts";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "검색",
  description: "블로그 포스트 검색",
  robots: { index: false, follow: true },
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q : "";
  const rawPage = typeof query.page === "string" ? query.page : undefined;
  const { page } = parsePageParam(rawPage);
  const result = await searchPosts(q, { page });
  return (
    <div className="page-shell">
      <SearchResults
        posts={result.posts}
        query={q}
        totalCount={result.totalCount}
      />
      {result.totalPages > 1 && result.page > 0 && (
        <Pagination
          page={result.page}
          totalPages={result.totalPages}
          href={{ pathname: routes.search, query: { q } }}
          aria-label="검색 결과 페이지"
          className="mt-14"
        />
      )}
    </div>
  );
}
