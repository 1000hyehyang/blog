export type BlogSeries = {
  slug: string;
  label: string;
  description?: string;
};
export type BlogCategory = {
  category: string;
  label: string;
  tagline: string;
  series: readonly BlogSeries[];
  showInNavigation?: boolean;
};

export const NOTICE_CATEGORY_SLUG = "notice";

export const categories: readonly BlogCategory[] = [
  {
    label: "Development",
    category: "development",
    tagline: "개발은 나의 동반자",
    series: [{ slug: "etc", label: "기타" }],
  },
  {
    label: "Study",
    category: "study",
    tagline: "공부는 죽을 때까지",
    series: [],
  },
  {
    label: "Art",
    category: "art",
    tagline: "한 장에 한세월",
    series: [{ slug: "persona", label: "페르소나" }],
  },
  {
    label: "Retrospective",
    category: "retrospective",
    tagline: "회고란 무엇인가",
    series: [],
  },
  {
    label: "Essay",
    category: "essay",
    tagline: "가볍게 끄적끄적",
    series: [{ slug: "life-updates", label: "여씨 근황" }],
  },
  {
    label: "Notice",
    category: NOTICE_CATEGORY_SLUG,
    tagline: "블로그 소식과 안내",
    series: [],
    showInNavigation: false,
  },
];
