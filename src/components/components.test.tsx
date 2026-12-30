import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { siteConfig } from "@/config/site";
import type { Post } from "@/domain/post";
import { ArtGallery } from "@/features/post/art-gallery";
import { ArtworkFrame } from "@/features/post/artwork-frame";
import { FeaturedPosts } from "@/features/post/featured-posts";
import { EmptyState } from "@/features/post/empty-state";
import { PostCard } from "@/features/post/post-card";
import { PostFooter } from "@/features/post/post-footer";
import { PostGrid } from "@/features/post/post-grid";
import { PostHero, PostHeroSkeleton } from "@/features/post/post-hero";
import { PostTags } from "@/features/post/post-tags";
import { HeaderSearch } from "@/features/search/header-search";
import { SearchResults } from "@/features/search/search-results";
import { CopyCodeButton } from "@/components/copy-code-button";
import { SiteFooter } from "@/components/layout/site-footer";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const post: Post = {
  id: "D_1",
  slug: "post-1",
  title: "첫 번째 Next.js 포스트",
  body: "서버 컴포넌트 본문",
  excerpt: "첫 번째 포스트 요약",
  coverImage: {
    src: "/og-default.png",
  },
  featured: true,
  featuredOrder: 1,
  published: true,
  tags: ["Next.js"],
  category: { name: "Development", slug: "development" },
  createdAt: "2026-07-20T00:00:00Z",
  lastEditedAt: "2026-07-22T00:00:00Z",
  commentsCount: 2,
  reactionsCount: 3,
};

afterEach(() => cleanup());

describe("PostGrid image loading", () => {
  it("loads every duplicate of the LCP image source eagerly", () => {
    const duplicate = { ...post, id: "D_2", slug: "post-2" };
    const other = {
      ...post,
      id: "D_3",
      slug: "post-3",
      coverImage: { src: "/other.png" },
    };
    const { container } = render(
      <PostGrid
        posts={[post, duplicate, other]}
        eagerImageSource={post.coverImage.src}
      />,
    );
    const images = container.querySelectorAll('img[alt=""]');

    expect(images[0]).toHaveAttribute("loading", "eager");
    expect(images[1]).toHaveAttribute("loading", "eager");
    expect(images[2]).toHaveAttribute("loading", "lazy");
  });
});

describe("ArtworkFrame", () => {
  it("uses the image's natural aspect ratio after it loads", async () => {
    const { container } = render(
      <ArtworkFrame image={{ src: "/og-default.png" }} sizes="100vw">
        <span>overlay</span>
      </ArtworkFrame>,
    );
    const image = container.querySelector("img");

    expect(container.firstElementChild).toHaveStyle({ aspectRatio: "0.8" });
    expect(image).not.toBeNull();

    Object.defineProperties(image, {
      naturalWidth: { configurable: true, value: 2400 },
      naturalHeight: { configurable: true, value: 1000 },
    });
    fireEvent.load(image!);

    await waitFor(() => {
      const aspectRatio = (container.firstElementChild as HTMLElement).style
        .aspectRatio;
      expect(Number.parseFloat(aspectRatio)).toBe(2.4);
    });
  });
});

describe("ArtGallery", () => {
  it("renders an unconfigured gallery image without using the Next loader", () => {
    const galleryImage = "https://example.com/artwork.jpg";
    const { container } = render(
      <ArtGallery
        posts={[
          {
            ...post,
            galleryImage: { src: galleryImage },
          },
        ]}
      />,
    );

    expect(container.querySelector("img")).toHaveAttribute("src", galleryImage);
    expect(screen.getByText(post.title).parentElement).toHaveClass(
      "opacity-0",
      "group-hover:opacity-100",
      "group-focus-visible:opacity-100",
    );
  });
});

describe("PostTags", () => {
  it("renders searchable hashtags", () => {
    render(<PostTags tags={["SpringBoot", "Java"]} />);

    expect(screen.getByRole("link", { name: "#SpringBoot" })).toHaveAttribute(
      "href",
      "/search?q=SpringBoot",
    );
    expect(screen.getByRole("link", { name: "#Java" })).toHaveAttribute(
      "href",
      "/search?q=Java",
    );
    expect(screen.getByText("Tag")).toHaveClass("section-label");
    expect(screen.getByRole("link", { name: "#SpringBoot" })).toHaveClass(
      "rounded-full",
    );
  });

  it("renders nothing when there are no tags", () => {
    const { container } = render(<PostTags tags={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("PostFooter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("로딩 중에는 태그와 공유 버튼에 포커스할 수 없다", () => {
    const { container } = render(<PostFooter post={post} loading />);
    expect(container.querySelector("footer")).not.toHaveClass("border-t");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("태그가 없으면 공유 버튼만 표시하고 태그 제목용 여백을 두지 않는다", () => {
    render(<PostFooter post={{ ...post, tags: [] }} />);
    expect(screen.queryByLabelText("포스트 태그")).not.toBeInTheDocument();
    const share = screen.getByRole("group", { name: "공유하기" });
    expect(share.parentElement).not.toHaveClass("md:mt-5");
  });

  it("카카오 SDK를 한 번만 초기화하고 매번 게시글 주소를 전달한다", () => {
    vi.stubEnv("NEXT_PUBLIC_KAKAO_JS_KEY", "test-key");
    const init = vi.fn();
    const sendScrap = vi.fn();
    vi.stubGlobal("Kakao", {
      isInitialized: () => init.mock.calls.length > 0,
      init,
      Share: { sendScrap },
    });
    render(<PostFooter post={post} />);
    const button = screen.getByRole("button", { name: /카카오톡/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(init).toHaveBeenCalledExactlyOnceWith("test-key");
    expect(sendScrap).toHaveBeenCalledTimes(2);
    expect(sendScrap).toHaveBeenCalledWith({
      requestUrl: `${siteConfig.url}/D_1`,
    });
  });
});

describe("포스트 UI", () => {
  it("PostHero에는 발행일만 표시한다", () => {
    const { container } = render(<PostHero post={post} />);
    const times = container.querySelectorAll("time");

    expect(times).toHaveLength(1);
    expect(times[0]).toHaveAttribute("datetime", post.createdAt);
    expect(container).not.toHaveTextContent("수정");
  });

  it("모든 상세 제목 위에 카테고리를 표시하고 Art 배경 이미지만 생략한다", () => {
    const { container, rerender } = render(<PostHero post={post} />);
    const heroCover = container.querySelector('header img[alt=""]');
    expect(heroCover).toBeInTheDocument();
    expect(heroCover).toHaveAttribute("loading", "eager");
    expect(heroCover).toHaveAttribute("fetchpriority", "high");
    expect(
      screen.getByRole("heading", { name: post.title }).previousElementSibling,
    ).toHaveTextContent("Development");

    rerender(
      <PostHero post={{ ...post, category: { name: "Art", slug: "art" } }} />,
    );
    expect(container.querySelector('header img[alt=""]')).toBeNull();
    const heading = screen.getByRole("heading", { name: post.title });
    expect(heading).toBeVisible();
    expect(heading.previousElementSibling).toHaveTextContent("Art");
    expect(screen.getByRole("img", { name: "블로그 프로필" })).toBeVisible();
  });

  it("Art 상세 로딩 제목은 실제 제목과 같은 테두리 레이아웃을 사용한다", () => {
    const art = { ...post, category: { name: "Art", slug: "art" } };
    const { container, rerender } = render(<PostHeroSkeleton post={art} />);
    const loadingHeader = container.querySelector("header");
    expect(loadingHeader).toHaveClass("border-b");
    expect(loadingHeader).not.toHaveClass("bg-muted");
    const loadingTitle = screen.getByText(art.title).parentElement;

    rerender(<PostHero post={art} />);
    expect(container.querySelector("header")).toHaveAttribute(
      "class",
      loadingHeader?.className,
    );
    expect(loadingTitle).toHaveClass(
      ...screen.getByRole("heading", { name: art.title }).classList,
    );
  });

  it("썸네일이 없는 포스트도 상세와 로딩 스켈레톤에서 Art와 같은 텍스트 헤더를 사용한다", () => {
    const withoutCover = { ...post, coverImage: { src: "" } };
    const { container, rerender } = render(
      <PostHeroSkeleton post={withoutCover} />,
    );
    const loadingHeader = container.querySelector("header");
    expect(loadingHeader).toHaveClass("border-b");
    expect(loadingHeader).not.toHaveClass("bg-muted");

    rerender(<PostHero post={withoutCover} />);
    expect(container.querySelector('header img[alt=""]')).toBeNull();
    expect(container.querySelector("header")).toHaveAttribute(
      "class",
      loadingHeader?.className,
    );
  });

  it("PostCard에 핵심 포스트 정보를 표시한다", () => {
    render(<PostCard post={post} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/D_1");
    expect(screen.getByText(post.title)).toBeVisible();
    expect(screen.getByText(post.excerpt)).toBeVisible();
  });

  it("FeaturedPosts 캐러셀 UI를 표시한다", () => {
    const second = {
      ...post,
      id: "D_2",
      slug: "post-2",
      title: "두 번째 포스트",
    };
    const { container } = render(
      <FeaturedPosts posts={[post, second]} enterDelayMs={670} />,
    );
    const images = container.querySelectorAll('img[alt=""]');
    const section = container.querySelector("section");

    expect(section).toHaveAttribute("data-home-enter", "");
    expect(section).toHaveStyle({ animationDelay: "670ms" });

    expect(screen.getByText("Featured")).toBeVisible();
    expect(screen.getByText(post.title)).toBeInTheDocument();
    expect(images[0]).toHaveAttribute("loading", "eager");
    expect(images[1]).toHaveAttribute("loading", "eager");
    expect(
      screen.getByRole("button", { name: "다음 featured 포스트" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "2번째 featured 포스트 보기" }),
    ).toBeVisible();
  });

  it("EmptyState 안내를 표시한다", () => {
    render(<EmptyState title="결과 없음" description="다시 검색하세요." />);
    expect(screen.getByRole("heading", { name: "결과 없음" })).toBeVisible();
  });

  it("SiteFooter에 RSS 피드 링크와 아이콘을 표시하고 이메일은 노출하지 않는다", () => {
    render(<SiteFooter />);
    const rssLink = screen.getByRole("link", { name: "RSS" });
    expect(rssLink).toHaveAttribute("href", "/feed.xml");
    expect(rssLink.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(
      screen.queryByText(siteConfig.socialLinks.email),
    ).not.toBeInTheDocument();
  });

  it("CopyCodeButton은 배치 모드에 따라 헤더 인라인 또는 플로팅 위치를 사용한다", () => {
    const { rerender } = render(<CopyCodeButton code="echo hi" />);
    const floating = screen.getByRole("button", { name: "코드 복사" });
    expect(floating).toHaveClass("absolute", "right-2", "top-2");

    rerender(<CopyCodeButton code="echo hi" placement="header" />);
    const header = screen.getByRole("button", { name: "코드 복사" });
    expect(header).not.toHaveClass("absolute");
  });
});

describe("검색과 테마 UI", () => {
  it("HeaderSearch가 검색 페이지로 제출한다", () => {
    render(<HeaderSearch />);
    const form = screen.getByRole("search");
    expect(form).toHaveAttribute("action", "/search");
    expect(form).toHaveAttribute("method", "get");
    expect(screen.getByRole("searchbox")).toHaveAttribute("name", "q");
  });

  it("SearchResults가 검색어에 맞는 포스트를 표시한다", () => {
    render(<SearchResults posts={[post]} query="Next.js" />);
    expect(screen.getByText(post.title)).toBeVisible();
    expect(screen.getByText(/검색 결과 1개/)).toBeVisible();
  });

  it("ThemeToggle이 문서 테마를 변경한다", async () => {
    const { ThemeProvider } =
      await import("@/components/layout/theme-provider");
    const { SiteHeader } = await import("@/components/layout/site-header");
    render(
      <ThemeProvider>
        <SiteHeader />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "다크 모드로 전환" }));
    await screen.findByRole("button", { name: "라이트 모드로 전환" });
    expect(document.documentElement).toHaveClass("dark");
  });

  it("MusicToggle이 재생 상태를 전환한다", async () => {
    const { ThemeProvider } =
      await import("@/components/layout/theme-provider");
    const { SiteHeader } = await import("@/components/layout/site-header");
    render(
      <ThemeProvider>
        <SiteHeader />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "음악 켜기" }));
    await screen.findByRole("button", { name: "음악 끄기" });
    expect(window.localStorage.getItem("blog-music-enabled")).toBe("true");
  });

  it("keeps rendering and playing music when preference reads and writes fail", async () => {
    const { MusicToggle } = await import("@/components/layout/music-toggle");
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new DOMException("blocked", "SecurityError");
      });
    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("quota", "QuotaExceededError");
      });
    try {
      render(<MusicToggle />);
      fireEvent.click(await screen.findByRole("button", { name: "음악 켜기" }));
      expect(
        await screen.findByRole("button", { name: "음악 끄기" }),
      ).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "음악 끄기" }));
      expect(
        await screen.findByRole("button", { name: "음악 켜기" }),
      ).toBeEnabled();
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});
