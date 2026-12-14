import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { searchPosts } from "@/infrastructure/github/posts";
import SearchPage from "./page";

vi.mock("server-only", () => ({}));
vi.mock("@/infrastructure/github/posts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/infrastructure/github/posts")>();
  return {
    ...actual,
    searchPosts: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each([
  {
    params: { q: " fixture ", page: "2" },
    q: " fixture ",
    page: 2,
  },
  {
    params: { q: ["fixture", "next"], page: ["1", "2"] },
    q: "",
    page: 1,
  },
  {
    params: { q: "fixture", page: ["1", "2"] },
    q: "fixture",
    page: 1,
  },
  {
    params: { q: "fixture", page: "invalid" },
    q: "fixture",
    page: 0,
  },
  { params: {}, q: "", page: 1 },
])(
  "normalizes search parameters $params at the page boundary",
  async ({ params, q, page }) => {
    vi.mocked(searchPosts).mockResolvedValue({
      posts: [],
      totalCount: 0,
      page: page || 0,
      totalPages: 3,
    });
    render(await SearchPage({ searchParams: Promise.resolve(params) }));

    expect(searchPosts).toHaveBeenCalledWith(q, { page });
    expect(
      screen.getByRole("heading", {
        name: q ? "검색 결과가 없습니다" : "검색어를 입력하세요",
      }),
    ).toBeVisible();
    if (page > 0) {
      expect(screen.getByRole("link", { name: "다음 페이지" })).toHaveAttribute(
        "href",
        `/search?${new URLSearchParams({ q, page: String(page + 1) })}`,
      );
    } else {
      expect(
        screen.queryByRole("navigation", { name: "검색 결과 페이지" }),
      ).toBeNull();
    }
  },
);
