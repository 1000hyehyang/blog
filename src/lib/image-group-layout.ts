import type { GroupImage } from "./image-group";

export const SLIDE_MIN_HEIGHT = 150;
export const SLIDE_MAX_HEIGHT = 496;
export const SLIDE_PEEK_RATIO = 0.18;
export const SLIDE_SCROLL_EPSILON = 2;
export const SLIDE_PROGRESS_EPSILON = 0.05;

export type SlideScrollMetrics = {
  /** Whether the horizontal track overflows the viewport enough to scroll. */
  scrollable: boolean;
  canScrollPrev: boolean;
  canScrollNext: boolean;
  /** Viewed portion of the track in percent (0-100); reaches 100 at maxScroll. */
  progress: number;
  /** 0-based index of the leading visible slide item (clamped to item count). */
  activeIndex: number;
};

export function createInitialSlideMetrics(count: number): SlideScrollMetrics {
  return {
    scrollable: count > 1,
    canScrollPrev: false,
    canScrollNext: count > 1,
    progress: count > 0 ? (1 / count) * 100 : 100,
    activeIndex: 0,
  };
}

export function areSlideMetricsEqual(
  a: SlideScrollMetrics,
  b: SlideScrollMetrics,
): boolean {
  return (
    a.scrollable === b.scrollable &&
    a.canScrollPrev === b.canScrollPrev &&
    a.canScrollNext === b.canScrollNext &&
    a.activeIndex === b.activeIndex &&
    Math.abs(a.progress - b.progress) < SLIDE_PROGRESS_EPSILON
  );
}

export function resolveImageAspectRatio(
  image: GroupImage | undefined,
  measuredRatios: Readonly<Record<string, number>>,
): number {
  if (!image) return 1;
  if (image.dimensions) {
    return image.dimensions.width / image.dimensions.height;
  }
  return measuredRatios[image.src] ?? 1;
}

export function buildCollageRows(count: number): number[][] {
  const rows: number[][] = [];
  for (let start = 0; start < count;) {
    const rowSize = count - start === 3 ? 3 : Math.min(2, count - start);
    rows.push(Array.from({ length: rowSize }, (_, offset) => start + offset));
    start += rowSize;
  }
  return rows;
}

export function computeSlideHeight({
  containerWidth,
  gap,
  firstRatio,
  secondRatio,
  imageCount,
}: {
  containerWidth: number;
  gap: number;
  firstRatio: number;
  secondRatio: number;
  imageCount: number;
}): number | undefined {
  if (containerWidth <= 0) return undefined;

  const hasPeek = imageCount > 2;
  const visibleGapCount = hasPeek ? 2 : 1;
  const availableWidth = Math.max(0, containerWidth - gap * visibleGapCount);
  const ratioSum = firstRatio + secondRatio + (hasPeek ? SLIDE_PEEK_RATIO : 0);
  if (availableWidth <= 0 || ratioSum <= 0) return SLIDE_MIN_HEIGHT;

  return Math.max(
    SLIDE_MIN_HEIGHT,
    Math.min(SLIDE_MAX_HEIGHT, availableWidth / ratioSum),
  );
}

export function computeSlideScrollMetrics({
  scrollLeft,
  scrollWidth,
  clientWidth,
  itemOffsets,
}: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  itemOffsets: readonly number[];
}): SlideScrollMetrics {
  const count = itemOffsets.length;
  if (clientWidth <= 0 || scrollWidth <= 0 || count === 0) {
    return createInitialSlideMetrics(count);
  }

  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  const scrollable = maxScroll > SLIDE_SCROLL_EPSILON;
  if (!scrollable) {
    return {
      scrollable: false,
      canScrollPrev: false,
      canScrollNext: false,
      progress: 100,
      activeIndex: Math.max(0, count - 1),
    };
  }

  const clampedScroll = Math.min(Math.max(0, scrollLeft), maxScroll);
  const canScrollPrev = clampedScroll > SLIDE_SCROLL_EPSILON;
  const canScrollNext = clampedScroll < maxScroll - SLIDE_SCROLL_EPSILON;

  const progress = !canScrollNext
    ? 100
    : Math.min(100, ((clampedScroll + clientWidth) / scrollWidth) * 100);

  let activeIndex = 0;
  if (!canScrollNext) {
    activeIndex = count - 1;
  } else {
    let minDistance = Infinity;
    for (let i = 0; i < count; i++) {
      const distance = Math.abs(itemOffsets[i] - clampedScroll);
      if (distance < minDistance) {
        minDistance = distance;
        activeIndex = i;
      }
    }
  }

  return {
    scrollable: true,
    canScrollPrev,
    canScrollNext,
    progress,
    activeIndex,
  };
}

export function findSlideScrollTarget({
  direction,
  scrollLeft,
  scrollWidth,
  clientWidth,
  itemOffsets,
}: {
  direction: -1 | 1;
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  itemOffsets: readonly number[];
}): { left: number; itemIndex: number } | null {
  const count = itemOffsets.length;
  if (count === 0) return null;

  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  if (maxScroll <= SLIDE_SCROLL_EPSILON) return null;

  if (direction === 1) {
    if (scrollLeft >= maxScroll - SLIDE_SCROLL_EPSILON) return null;
    const nextIndex = itemOffsets.findIndex(
      (offset) => offset > scrollLeft + SLIDE_SCROLL_EPSILON,
    );
    if (nextIndex === -1) {
      return { left: maxScroll, itemIndex: count - 1 };
    }
    const targetLeft = Math.min(itemOffsets[nextIndex], maxScroll);
    const reachesEnd = targetLeft >= maxScroll - SLIDE_SCROLL_EPSILON;
    return {
      left: targetLeft,
      itemIndex: reachesEnd ? count - 1 : nextIndex,
    };
  }

  if (scrollLeft <= SLIDE_SCROLL_EPSILON) return null;
  for (let i = count - 1; i >= 0; i--) {
    if (itemOffsets[i] < scrollLeft - SLIDE_SCROLL_EPSILON) {
      return { left: Math.max(0, itemOffsets[i]), itemIndex: i };
    }
  }
  return { left: 0, itemIndex: 0 };
}
