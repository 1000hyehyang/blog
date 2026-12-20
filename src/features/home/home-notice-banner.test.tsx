import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HomeNoticeBanner } from "./home-notice-banner";

afterEach(() => cleanup());

describe("HomeNoticeBanner", () => {
  it("공지 포스트가 없으면 아무것도 렌더링하지 않는다", () => {
    const { container } = render(<HomeNoticeBanner notices={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("공지 포스트가 1개면 이동 화살표 없이 배지와 링크만 표시한다", () => {
    render(
      <HomeNoticeBanner
        notices={[{ id: "N_1", title: "블로그 리뉴얼 안내" }]}
      />,
    );

    const link = screen.getByRole("link", { name: /블로그 리뉴얼 안내/ });
    expect(link).toHaveAttribute("href", "/N_1");
    expect(screen.getByText("공지")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "이전 공지" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "다음 공지" }),
    ).not.toBeInTheDocument();
  });

  it("공지 포스트가 여러 개면 이전·다음 버튼으로 순환 이동한다", () => {
    render(
      <HomeNoticeBanner
        notices={[
          { id: "N_1", title: "첫 번째 공지" },
          { id: "N_2", title: "두 번째 공지" },
        ]}
      />,
    );

    const prevButton = screen.getByRole("button", { name: "이전 공지" });
    const nextButton = screen.getByRole("button", { name: "다음 공지" });

    expect(screen.getByRole("link", { name: /첫 번째 공지/ })).toHaveAttribute(
      "href",
      "/N_1",
    );

    fireEvent.click(nextButton);
    expect(screen.getByRole("link", { name: /두 번째 공지/ })).toHaveAttribute(
      "href",
      "/N_2",
    );

    fireEvent.click(nextButton);
    expect(screen.getByRole("link", { name: /첫 번째 공지/ })).toHaveAttribute(
      "href",
      "/N_1",
    );

    fireEvent.click(prevButton);
    expect(screen.getByRole("link", { name: /두 번째 공지/ })).toHaveAttribute(
      "href",
      "/N_2",
    );
  });

  it("enterDelayMs가 전달되면 등장 애니메이션 속성과 지연 시간을 적용한다", () => {
    const { container } = render(
      <HomeNoticeBanner
        notices={[{ id: "N_1", title: "공지" }]}
        enterDelayMs={590}
      />,
    );
    const section = container.querySelector("section");

    expect(section).toHaveAttribute("data-home-enter", "");
    expect(section).toHaveStyle({ animationDelay: "590ms" });
  });
});
