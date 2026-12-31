import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageGroupDisplay } from "./image-group";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const threeImages = [
  { src: "/one.png", alt: "첫째", dimensions: { width: 800, height: 600 } },
  { src: "/two.png", alt: "둘째", dimensions: { width: 800, height: 600 } },
  { src: "/three.png", alt: "셋째", dimensions: { width: 800, height: 600 } },
];

function mockSlideViewport(
  container: HTMLElement,
  {
    clientWidth,
    scrollWidth,
    offsets,
  }: { clientWidth: number; scrollWidth: number; offsets: number[] },
) {
  const viewport = container.querySelector('[data-slot="image-group"] > span')!;
  let scrollLeft = 0;

  Object.defineProperty(viewport, "clientWidth", {
    configurable: true,
    get: () => clientWidth,
  });
  Object.defineProperty(viewport, "scrollWidth", {
    configurable: true,
    get: () => scrollWidth,
  });
  Object.defineProperty(viewport, "offsetLeft", {
    configurable: true,
    get: () => 0,
  });
  Object.defineProperty(viewport, "scrollLeft", {
    configurable: true,
    get: () => scrollLeft,
    set: (value: number) => {
      scrollLeft = value;
    },
  });

  const scrollTo = vi.fn(({ left }: ScrollToOptions) => {
    scrollLeft = Math.min(Math.max(0, left ?? 0), scrollWidth - clientWidth);
  });
  Object.defineProperty(viewport, "scrollTo", {
    configurable: true,
    value: scrollTo,
  });

  const items = viewport.querySelectorAll<HTMLElement>("[data-slide-item]");
  items.forEach((item, index) => {
    Object.defineProperty(item, "offsetLeft", {
      configurable: true,
      get: () => offsets[index] ?? 0,
    });
  });

  return { viewport, scrollTo, getScrollLeft: () => scrollLeft };
}

describe("ImageGroupDisplay", () => {
  it("exposes slot attributes so editor button rules do not leak into image group controls", () => {
    const { container } = render(
      <ImageGroupDisplay
        images={threeImages}
        layout="slide"
        onImageClick={vi.fn()}
        onCoverClick={vi.fn()}
        onRemoveClick={vi.fn()}
      />,
    );

    expect(
      container.querySelector('[data-slot="image-group"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelectorAll('[data-slot="image-photo-action"]'),
    ).toHaveLength(6);
  });

  it("hides arrows and progress bar when all slide photos already fit in the viewport", () => {
    const { container } = render(
      <ImageGroupDisplay images={threeImages.slice(0, 2)} layout="slide" />,
    );
    const { viewport } = mockSlideViewport(container, {
      clientWidth: 760,
      scrollWidth: 760,
      offsets: [0, 383],
    });

    fireEvent.scroll(viewport);

    expect(screen.getByRole("button", { name: "이전 사진" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "다음 사진" })).toBeDisabled();
    expect(container.querySelector('[aria-hidden="true"] span')).toBeNull();
  });

  it("updates arrows and progress to 100% when scrolling reaches the end of a slide strip", () => {
    const onImageClick = vi.fn();
    const { container } = render(
      <ImageGroupDisplay
        images={threeImages}
        layout="slide"
        onImageClick={onImageClick}
      />,
    );
    const { viewport, scrollTo } = mockSlideViewport(container, {
      clientWidth: 760,
      scrollWidth: 1060,
      offsets: [0, 356, 712],
    });

    fireEvent.scroll(viewport);

    const prev = screen.getByRole("button", { name: "이전 사진" });
    const next = screen.getByRole("button", { name: "다음 사진" });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();

    fireEvent.click(next);
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ left: 300 }),
    );
    expect(onImageClick).toHaveBeenLastCalledWith(2);

    fireEvent.scroll(viewport);
    expect(prev).toBeEnabled();
    expect(next).toBeDisabled();

    const progressFill = container.querySelector<HTMLElement>(
      '[aria-hidden="true"] > span',
    );
    expect(progressFill?.style.width).toBe("100%");

    fireEvent.click(prev);
    expect(scrollTo).toHaveBeenLastCalledWith(
      expect.objectContaining({ left: 0 }),
    );
    expect(onImageClick).toHaveBeenLastCalledWith(0);
  });

  it("skips ResizeObserver setup for non-slide image groups", () => {
    const observe = vi.fn();
    const originalResizeObserver = window.ResizeObserver;
    window.ResizeObserver = class {
      observe = observe;
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      render(<ImageGroupDisplay images={threeImages} layout="collage" />);
      expect(observe).not.toHaveBeenCalled();
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });
});
