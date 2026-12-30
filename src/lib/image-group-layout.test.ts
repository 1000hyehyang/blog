import { describe, expect, it } from "vitest";
import {
  SLIDE_MAX_HEIGHT,
  SLIDE_MIN_HEIGHT,
  buildCollageRows,
  computeSlideHeight,
  computeSlideScrollMetrics,
  findSlideScrollTarget,
  resolveImageAspectRatio,
} from "./image-group-layout";

describe("image-group-layout", () => {
  it("partitions collage images into balanced rows of 2 and 3 without orphans", () => {
    expect(buildCollageRows(2)).toEqual([[0, 1]]);
    expect(buildCollageRows(3)).toEqual([[0, 1, 2]]);
    expect(buildCollageRows(4)).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(buildCollageRows(5)).toEqual([
      [0, 1],
      [2, 3, 4],
    ]);
    expect(buildCollageRows(7)).toEqual([
      [0, 1],
      [2, 3],
      [4, 5, 6],
    ]);
  });

  it("accounts for viewport gap in slide height so 2 images fit flush", () => {
    const height = computeSlideHeight({
      containerWidth: 760,
      gap: 6.4,
      firstRatio: 4 / 3,
      secondRatio: 4 / 3,
      imageCount: 2,
    });
    expect(height).toBeCloseTo((760 - 6.4) / (8 / 3), 4);
    expect(height! * (4 / 3) * 2 + 6.4).toBeCloseTo(760, 4);
  });

  it("clamps slide height to min/max bounds and reserves peek space for 3+ images", () => {
    expect(
      computeSlideHeight({
        containerWidth: 0,
        gap: 6.4,
        firstRatio: 1,
        secondRatio: 1,
        imageCount: 3,
      }),
    ).toBeUndefined();

    expect(
      computeSlideHeight({
        containerWidth: 760,
        gap: 6.4,
        firstRatio: 0.4,
        secondRatio: 0.4,
        imageCount: 2,
      }),
    ).toBe(SLIDE_MAX_HEIGHT);

    expect(
      computeSlideHeight({
        containerWidth: 320,
        gap: 4,
        firstRatio: 2.5,
        secondRatio: 2.5,
        imageCount: 3,
      }),
    ).toBe(SLIDE_MIN_HEIGHT);
  });

  it("marks a slide track non-scrollable when all images already fit inside the viewport", () => {
    const metrics = computeSlideScrollMetrics({
      scrollLeft: 0,
      scrollWidth: 760,
      clientWidth: 760,
      itemOffsets: [0, 383],
    });
    expect(metrics).toEqual({
      scrollable: false,
      canScrollPrev: false,
      canScrollNext: false,
      progress: 100,
      activeIndex: 1,
    });
  });

  it("reaches 100% progress and disables Next as soon as maxScroll is reached", () => {
    const itemOffsets = [0, 356, 712, 1068];
    const clientWidth = 760;
    const scrollWidth = 1420;
    const maxScroll = scrollWidth - clientWidth; // 660

    const atStart = computeSlideScrollMetrics({
      scrollLeft: 0,
      scrollWidth,
      clientWidth,
      itemOffsets,
    });
    expect(atStart.scrollable).toBe(true);
    expect(atStart.canScrollPrev).toBe(false);
    expect(atStart.canScrollNext).toBe(true);
    expect(atStart.progress).toBeCloseTo((760 / 1420) * 100, 3);
    expect(atStart.activeIndex).toBe(0);

    const atEnd = computeSlideScrollMetrics({
      scrollLeft: maxScroll,
      scrollWidth,
      clientWidth,
      itemOffsets,
    });
    expect(atEnd.scrollable).toBe(true);
    expect(atEnd.canScrollPrev).toBe(true);
    expect(atEnd.canScrollNext).toBe(false);
    expect(atEnd.progress).toBe(100);
    expect(atEnd.activeIndex).toBe(3);
  });

  it("navigates forward to maxScroll and backward without wasted clicks", () => {
    const itemOffsets = [0, 356, 712, 1068];
    const clientWidth = 760;
    const scrollWidth = 1420; // maxScroll = 660

    expect(
      findSlideScrollTarget({
        direction: 1,
        scrollLeft: 0,
        scrollWidth,
        clientWidth,
        itemOffsets,
      }),
    ).toEqual({ left: 356, itemIndex: 1 });

    expect(
      findSlideScrollTarget({
        direction: 1,
        scrollLeft: 356,
        scrollWidth,
        clientWidth,
        itemOffsets,
      }),
    ).toEqual({ left: 660, itemIndex: 3 });

    expect(
      findSlideScrollTarget({
        direction: 1,
        scrollLeft: 660,
        scrollWidth,
        clientWidth,
        itemOffsets,
      }),
    ).toBeNull();

    expect(
      findSlideScrollTarget({
        direction: -1,
        scrollLeft: 660,
        scrollWidth,
        clientWidth,
        itemOffsets,
      }),
    ).toEqual({ left: 356, itemIndex: 1 });

    expect(
      findSlideScrollTarget({
        direction: -1,
        scrollLeft: 356,
        scrollWidth,
        clientWidth,
        itemOffsets,
      }),
    ).toEqual({ left: 0, itemIndex: 0 });
  });

  it("resolves aspect ratio from intrinsic dimensions before measured ratios", () => {
    expect(
      resolveImageAspectRatio(
        {
          src: "/a.png",
          alt: "a",
          dimensions: { width: 1600, height: 800 },
        },
        { "/a.png": 1 },
      ),
    ).toBe(2);
    expect(
      resolveImageAspectRatio({ src: "/b.png", alt: "b" }, { "/b.png": 0.75 }),
    ).toBe(0.75);
    expect(resolveImageAspectRatio(undefined, {})).toBe(1);
  });
});
