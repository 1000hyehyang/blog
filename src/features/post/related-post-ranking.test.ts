import { describe, expect, it } from "vitest";

import type { Post } from "@/domain/post";

import { rankRelatedPosts } from "./related-post-ranking";

const NOW = new Date("2026-08-01T00:00:00Z");

function category(slug: string): Post["category"] {
  return { name: slug, slug };
}

function createPost(overrides: Partial<Post> & { number: number }): Post {
  const { number, ...rest } = overrides;

  return {
    id: `D_${number}`,
    slug: `post-${overrides.number}`,
    title: `고유 제목 ${number}`,
    body: "본문",
    excerpt: "요약",
    coverImage: {
      src: "/og-default.png",
    },
    featured: false,
    published: true,
    tags: [],
    category: category("development"),
    createdAt: "2026-01-01T00:00:00Z",
    lastEditedAt: null,
    commentsCount: 0,
    reactionsCount: 0,
    ...rest,
  };
}

describe("rankRelatedPosts", () => {
  it("공통 태그와 같은 카테고리 보너스를 합산해 정렬하고 카테고리만 같은 글은 제외한다", () => {
    const current = createPost({
      number: 1,
      title: "캐시 무효화 이해하기",
      tags: ["React", "TypeScript"],
    });
    const sameCategoryOnly = createPost({
      number: 2,
      title: "데이터베이스 트랜잭션",
    });
    const oneTagSameCategory = createPost({
      number: 3,
      title: "상태 관리 설계",
      tags: ["React"],
    });
    const oneTagOtherCategory = createPost({
      number: 4,
      title: "컴포넌트 테스트 작성법",
      category: category("frontend"),
      tags: ["React"],
    });
    const twoSharedTags = createPost({
      number: 5,
      title: "접근성 높은 폼 만들기",
      category: category("frontend"),
      tags: ["react", "typescript"],
    });

    expect(
      rankRelatedPosts(
        [
          sameCategoryOnly,
          oneTagOtherCategory,
          oneTagSameCategory,
          twoSharedTags,
        ],
        current,
        { now: NOW },
      ),
    ).toEqual([twoSharedTags, oneTagSameCategory, oneTagOtherCategory]);
  });

  it("태그의 대소문자, 공백, Unicode를 정규화하고 중복은 한 번만 센다", () => {
    const current = createPost({
      number: 1,
      title: "서버 렌더링 안내서",
      tags: [" TypeScript "],
    });
    const sameCategoryWithTag = createPost({
      number: 2,
      title: "브라우저 렌더링 과정",
      tags: ["TypeScript"],
    });
    const duplicatedTag = createPost({
      number: 3,
      title: "정적 분석 도구",
      category: category("tools"),
      tags: ["typescript", " TYPESCRIPT ", "ＴＹＰＥＳＣＲＩＰＴ"],
    });

    expect(
      rankRelatedPosts([duplicatedTag, sameCategoryWithTag], current, {
        now: NOW,
      }),
    ).toEqual([sameCategoryWithTag, duplicatedTag]);
  });

  it("제목 토큰의 Jaccard 유사도를 반영하고 관련 없는 글은 제외한다", () => {
    const current = createPost({
      number: 1,
      title: "Next.js App Router 캐시",
      category: category("framework"),
    });
    const closeTitle = createPost({
      number: 2,
      title: "Next.js App Router 캐시 전략",
      category: category("performance"),
      createdAt: "2024-01-01T00:00:00Z",
    });
    const partialTitle = createPost({
      number: 3,
      title: "Next.js 라우팅 이해하기",
      category: category("routing"),
      createdAt: "2025-01-01T00:00:00Z",
    });
    const unrelated = createPost({
      number: 4,
      title: "CSS 그리드 레이아웃",
      category: category("css"),
      createdAt: "2026-07-31T00:00:00Z",
    });

    expect(
      rankRelatedPosts([unrelated, partialTitle, closeTitle], current, {
        now: NOW,
      }),
    ).toEqual([closeTitle, partialTitle]);
  });

  it("관련도 점수가 같으면 더 최근 글을 우선한다", () => {
    const current = createPost({
      number: 1,
      title: "현재 아티클",
      tags: ["시스템"],
    });
    const older = createPost({
      number: 2,
      title: "운영체제 스케줄러",
      tags: ["시스템"],
      createdAt: "2025-01-01T00:00:00Z",
    });
    const newer = createPost({
      number: 3,
      title: "데이터베이스 인덱스",
      tags: ["시스템"],
      createdAt: "2026-07-01T00:00:00Z",
    });

    expect(rankRelatedPosts([older, newer], current, { now: NOW })).toEqual([
      newer,
      older,
    ]);
  });

  it("현재 글, 비공개 글, 카테고리만 같거나 관련도가 없는 글은 제외한다", () => {
    const current = createPost({
      number: 1,
      title: "캐싱 완전 정복",
      category: category("backend"),
      tags: ["캐시"],
    });
    const related = createPost({
      number: 2,
      title: "데이터 구조",
      category: category("backend"),
      tags: ["캐시"],
      createdAt: "2024-01-01T00:00:00Z",
    });
    const sameCategoryOnly = createPost({
      number: 6,
      title: "트랜잭션 격리 수준",
      category: category("backend"),
      createdAt: "2026-07-15T00:00:00Z",
    });
    const draft = createPost({
      number: 3,
      title: "비공개 캐싱 글",
      category: category("backend"),
      tags: ["캐시"],
      published: false,
    });
    const olderUnrelated = createPost({
      number: 4,
      title: "홈 베이킹 입문",
      category: category("life"),
      createdAt: "2025-01-01T00:00:00Z",
    });
    const newerUnrelated = createPost({
      number: 5,
      title: "제주 여행 기록",
      category: category("travel"),
      createdAt: "2026-07-01T00:00:00Z",
    });

    expect(
      rankRelatedPosts(
        [
          current,
          draft,
          sameCategoryOnly,
          olderUnrelated,
          related,
          newerUnrelated,
        ],
        current,
        { now: NOW },
      ),
    ).toEqual([related]);
  });

  it("동점이면 작성일과 포스트 번호로 결과를 결정한다", () => {
    const current = createPost({
      number: 1,
      title: "현재 아티클",
      tags: ["CS"],
    });
    const third = createPost({
      number: 3,
      title: "네트워크 계층",
      tags: ["CS"],
    });
    const second = createPost({
      number: 2,
      title: "프로세스 동기화",
      tags: ["CS"],
    });

    expect(rankRelatedPosts([third, second], current, { now: NOW })).toEqual([
      second,
      third,
    ]);
  });

  it("잘못된 작성일을 안전하게 처리한다", () => {
    const current = createPost({
      number: 1,
      title: "현재 아티클",
      tags: ["CS"],
    });
    const invalidDate = createPost({
      number: 2,
      title: "분산 시스템",
      tags: ["CS"],
      createdAt: "invalid-date",
    });
    const validDate = createPost({
      number: 3,
      title: "컴파일러 구조",
      tags: ["CS"],
      createdAt: "2025-01-01T00:00:00Z",
    });

    expect(
      rankRelatedPosts([invalidDate, validDate], current, { now: NOW }),
    ).toEqual([validDate, invalidDate]);
  });

  it("같은 카테고리의 같은 시리즈 글을 우선 추천하고 다른 카테고리의 동명 시리즈는 구분한다", () => {
    const current = createPost({
      number: 1,
      title: "페르소나 1편",
      category: category("art"),
      series: "persona",
      tags: ["일러스트"],
    });
    const sameCategoryWithTag = createPost({
      number: 2,
      title: "배경 습작",
      category: category("art"),
      tags: ["일러스트"],
    });
    const sameSeries = createPost({
      number: 3,
      title: "페르소나 2편",
      category: category("art"),
      series: "persona",
    });
    const otherCategorySameSeriesSlug = createPost({
      number: 4,
      title: "에세이 기록",
      category: category("essay"),
      series: "persona",
    });

    expect(
      rankRelatedPosts(
        [sameCategoryWithTag, otherCategorySameSeriesSlug, sameSeries],
        current,
        { now: NOW },
      ),
    ).toEqual([sameSeries, sameCategoryWithTag]);
  });

  it("공통 태그가 겹칠 때 흔한 태그보다 희소한 태그에 더 높은 가중치를 부여한다", () => {
    const current = createPost({
      number: 1,
      title: "코드 하이라이팅 적용기",
      tags: ["개발", "Shiki"],
    });
    const rareTagPost = createPost({
      number: 2,
      title: "마크다운 테마 설정",
      category: category("study"),
      tags: ["Shiki"],
      createdAt: "2026-01-01T00:00:00Z",
    });
    const commonTagPost = createPost({
      number: 3,
      title: "회고 기록",
      category: category("retrospective"),
      tags: ["개발"],
      createdAt: "2026-07-01T00:00:00Z",
    });
    const extraCommon1 = createPost({
      number: 4,
      title: "도구 정리 1",
      category: category("essay"),
      tags: ["개발"],
      createdAt: "2025-01-01T00:00:00Z",
    });
    const extraCommon2 = createPost({
      number: 5,
      title: "도구 정리 2",
      category: category("essay"),
      tags: ["개발"],
      createdAt: "2025-02-01T00:00:00Z",
    });

    expect(
      rankRelatedPosts(
        [commonTagPost, extraCommon1, extraCommon2, rareTagPost],
        current,
        { limit: 2, now: NOW },
      ),
    ).toEqual([rareTagPost, commonTagPost]);
  });

  it("최신성 점수와 동점 정렬에 createdAt 대신 publishedAt을 우선 사용한다", () => {
    const current = createPost({
      number: 1,
      title: "현재 아티클",
      tags: ["발행일"],
    });
    const createdEarlierPublishedLater = createPost({
      number: 2,
      title: "오래 초안으로 둔 글",
      tags: ["발행일"],
      createdAt: "2024-01-01T00:00:00Z",
      publishedAt: "2026-07-20T00:00:00Z",
    });
    const createdLaterPublishedEarlier = createPost({
      number: 3,
      title: "먼저 발행한 글",
      tags: ["발행일"],
      createdAt: "2026-05-01T00:00:00Z",
      publishedAt: "2026-05-01T00:00:00Z",
    });

    expect(
      rankRelatedPosts(
        [createdLaterPublishedEarlier, createdEarlierPublishedLater],
        current,
        { now: NOW },
      ),
    ).toEqual([createdEarlierPublishedLater, createdLaterPublishedEarlier]);
  });

  it("limit을 검증하고 입력 배열을 변경하지 않는다", () => {
    const current = createPost({
      number: 1,
      title: "현재 아티클",
      tags: ["CS"],
    });
    const second = createPost({
      number: 2,
      title: "관계형 데이터베이스",
      tags: ["CS"],
    });
    const third = createPost({
      number: 3,
      title: "네트워크 프로토콜",
      tags: ["CS"],
    });
    const posts = [third, current, second];
    const originalOrder = [...posts];

    expect(
      rankRelatedPosts(posts, current, { limit: 1.9, now: NOW }),
    ).toHaveLength(1);
    expect(rankRelatedPosts(posts, current, { limit: 0, now: NOW })).toEqual(
      [],
    );
    expect(rankRelatedPosts(posts, current, { limit: -1, now: NOW })).toEqual(
      [],
    );
    expect(posts).toEqual(originalOrder);
  });
});
