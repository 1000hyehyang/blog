import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClickRipple } from "./click-ripple";

function mockReducedMotion(matches: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.includes("prefers-reduced-motion") ? matches : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ClickRipple", () => {
  it("모션 축소 설정 시 클릭 리스너와 리플을 생성하지 않는다", () => {
    mockReducedMotion(true);
    const { container } = render(<ClickRipple />);

    fireEvent.pointerDown(window, { button: 0, clientX: 40, clientY: 60 });
    expect(container).toBeEmptyDOMElement();
  });

  it("클릭 시 리플을 렌더링하고 650ms 후 제거한다", () => {
    vi.useFakeTimers();
    mockReducedMotion(false);
    const { container } = render(<ClickRipple />);

    expect(container).toBeEmptyDOMElement();

    fireEvent.pointerDown(window, { button: 0, clientX: 40, clientY: 60 });
    expect(container.querySelectorAll(".click-ripple")).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(container).toBeEmptyDOMElement();
  });
});
