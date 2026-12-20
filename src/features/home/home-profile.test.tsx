import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  HomeProfile,
  HomeProfileSkeleton,
  type HomeProfileProps,
} from "./home-profile";

const defaultProps: HomeProfileProps = {
  name: "천혜향",
  handle: "1000hyehyang",
  avatar: "/blog-profile.png",
  hoverAvatar: "/blog-profile-hover.png",
  bio: "WELCOME! (o゜▽゜)o☆",
  postCount: 120,
};

afterEach(() => cleanup());

describe("HomeProfile", () => {
  it("블로그 주인장의 프로필 이미지, 이름, 핸들, 포스트 수와 소개를 표시한다", () => {
    render(<HomeProfile {...defaultProps} />);

    expect(
      screen.getByRole("img", { name: "천혜향 프로필 사진" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 2, name: "천혜향" }),
    ).toBeVisible();
    expect(screen.getByText("1000hyehyang")).toBeVisible();
    expect(screen.getByText("포스트 120개")).toBeVisible();
    expect(screen.getByText("WELCOME! (o゜▽゜)o☆")).toBeVisible();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("호버 이미지가 있으면 지연·저우선순위로 크로스페이드 오버레이를 렌더링하고 없으면 생략한다", () => {
    const { container, rerender } = render(<HomeProfile {...defaultProps} />);
    const mainImage = screen.getByRole("img", { name: "천혜향 프로필 사진" });
    const hoverImage = container.querySelector('img[aria-hidden="true"]');

    expect(mainImage).toHaveAttribute("loading", "eager");
    expect(hoverImage).toBeInTheDocument();
    expect(hoverImage).toHaveAttribute("loading", "lazy");
    expect(hoverImage).toHaveAttribute("fetchpriority", "low");
    expect(hoverImage).toHaveClass(
      "opacity-0",
      "transition-opacity",
      "group-hover:opacity-100",
    );

    rerender(<HomeProfile {...defaultProps} hoverAvatar={undefined} />);
    expect(container.querySelector('img[aria-hidden="true"]')).toBeNull();
  });

  it("포스트 수에 천 단위 구분 기호를 적용한다", () => {
    render(<HomeProfile {...defaultProps} postCount={1234} />);

    expect(screen.getByText("포스트 1,234개")).toBeVisible();
  });

  it("enterDelayMs가 전달되면 등장 애니메이션 속성과 지연 시간을 적용한다", () => {
    const { container } = render(
      <HomeProfile {...defaultProps} enterDelayMs={510} />,
    );
    const section = container.querySelector("section");

    expect(section).toHaveAttribute("data-home-enter", "");
    expect(section).toHaveStyle({ animationDelay: "510ms" });
  });

  it("로딩 스켈레톤은 스크린 리더에서 숨겨지고 프로필과 동일한 컨테이너 클래스를 유지한다", () => {
    const { container, rerender } = render(<HomeProfileSkeleton />);
    const skeletonSection = container.querySelector("section");
    expect(skeletonSection).toHaveAttribute("aria-hidden", "true");

    const skeletonClassName = skeletonSection?.className;
    rerender(<HomeProfile {...defaultProps} />);
    expect(container.querySelector("section")).toHaveAttribute(
      "class",
      skeletonClassName,
    );
  });
});
