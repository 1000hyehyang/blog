"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { GroupImage, ImageGroupLayout } from "@/lib/image-group";
import {
  areSlideMetricsEqual,
  buildCollageRows,
  computeSlideHeight,
  computeSlideScrollMetrics,
  createInitialSlideMetrics,
  findSlideScrollTarget,
  resolveImageAspectRatio,
  type SlideScrollMetrics,
} from "@/lib/image-group-layout";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import { ImagePhotoActions, photoActionClassName } from "./image-photo-actions";
import styles from "./image-group.module.css";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function readItemOffsets(viewport: HTMLElement): number[] {
  const items = viewport.querySelectorAll<HTMLElement>("[data-slide-item]");
  return Array.from(items, (item) => item.offsetLeft - viewport.offsetLeft);
}

function readViewportGap(viewport: HTMLElement | null): number {
  if (!viewport) return 0;
  const computed = getComputedStyle(viewport);
  const gap = parseFloat(computed.columnGap || computed.gap);
  return Number.isFinite(gap) ? gap : 0;
}

export function ImageGroupDisplay({
  images,
  layout,
  caption,
  coverSrc,
  selectedIndex,
  onImageClick,
  onCoverClick,
  onRemoveClick,
  className = "",
}: {
  images: GroupImage[];
  layout: ImageGroupLayout;
  caption?: string;
  coverSrc?: string;
  selectedIndex?: number;
  onImageClick?: (index: number) => void;
  onCoverClick?: (index: number) => void;
  onRemoveClick?: (index: number) => void;
  className?: string;
}) {
  const groupRef = useRef<HTMLSpanElement>(null);
  const viewportRef = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [containerSize, setContainerSize] = useState({ width: 0, gap: 0 });
  const [scrollMetrics, setScrollMetrics] = useState<SlideScrollMetrics>(() =>
    createInitialSlideMetrics(images.length),
  );

  const imageRatio = useCallback(
    (image: GroupImage | undefined) => resolveImageAspectRatio(image, ratios),
    [ratios],
  );

  const syncScrollMetrics = useCallback(() => {
    if (layout !== "slide") return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const next = computeSlideScrollMetrics({
      scrollLeft: viewport.scrollLeft,
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      itemOffsets: readItemOffsets(viewport),
    });
    setScrollMetrics((current) =>
      areSlideMetricsEqual(current, next) ? current : next,
    );
  }, [layout]);

  const recordLoadedRatio = useCallback(
    (src: string, naturalWidth: number, naturalHeight: number) => {
      if (!naturalWidth || !naturalHeight) return;
      const ratio = naturalWidth / naturalHeight;
      setRatios((current) =>
        current[src] === ratio ? current : { ...current, [src]: ratio },
      );
    },
    [],
  );

  useIsomorphicLayoutEffect(() => {
    if (layout !== "slide") return;
    const group = groupRef.current;
    if (!group) return;
    const updateSize = () => {
      const nextWidth = group.getBoundingClientRect().width;
      const nextGap = readViewportGap(viewportRef.current);
      setContainerSize((current) =>
        current.width === nextWidth && current.gap === nextGap
          ? current
          : { width: nextWidth, gap: nextGap },
      );
      syncScrollMetrics();
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(group);
    if (viewportRef.current) observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [layout, syncScrollMetrics]);

  // Recover intrinsic ratios for images already cached before React hydration.
  useEffect(() => {
    if (layout === "individual") return;
    const group = groupRef.current;
    if (!group) return;
    const elements = group.querySelectorAll<HTMLImageElement>("img");
    elements.forEach((element) => {
      const src = element.getAttribute("src");
      if (
        src &&
        element.complete &&
        element.naturalWidth &&
        element.naturalHeight
      ) {
        recordLoadedRatio(src, element.naturalWidth, element.naturalHeight);
      }
    });
  }, [images, layout, recordLoadedRatio]);

  const slideHeight = useMemo(() => {
    if (layout !== "slide") return undefined;
    return computeSlideHeight({
      containerWidth: containerSize.width,
      gap: containerSize.gap,
      firstRatio: imageRatio(images[0]),
      secondRatio: imageRatio(images[1]),
      imageCount: images.length,
    });
  }, [containerSize.gap, containerSize.width, imageRatio, images, layout]);

  useEffect(() => {
    if (layout !== "slide") return;
    syncScrollMetrics();
  }, [images, layout, ratios, slideHeight, syncScrollMetrics]);

  const navigate = (direction: -1 | 1) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const itemOffsets = readItemOffsets(viewport);
    const target = findSlideScrollTarget({
      direction,
      scrollLeft: viewport.scrollLeft,
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      itemOffsets,
    });
    if (!target) return;

    viewport.scrollTo({
      left: target.left,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });

    const next = computeSlideScrollMetrics({
      scrollLeft: target.left,
      scrollWidth: viewport.scrollWidth,
      clientWidth: viewport.clientWidth,
      itemOffsets,
    });
    setScrollMetrics((current) =>
      areSlideMetricsEqual(current, next) ? current : next,
    );
    onImageClick?.(target.itemIndex);
  };

  const collageRows = useMemo(
    () => (layout === "collage" ? buildCollageRows(images.length) : []),
    [images.length, layout],
  );

  const renderItem = (imageIndex: number) => {
    const image = images[imageIndex];
    const activeCover = coverSrc === image.src;
    const content = (
      <img
        src={image.src}
        alt={image.alt}
        width={image.dimensions?.width}
        height={image.dimensions?.height}
        loading="lazy"
        draggable={false}
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          recordLoadedRatio(image.src, naturalWidth, naturalHeight);
          syncScrollMetrics();
        }}
      />
    );
    return (
      <span
        key={`${image.src}-${imageIndex}`}
        className={`${styles.item} ${photoActionClassName}`}
        data-current={selectedIndex === imageIndex || undefined}
        data-slide-item={layout === "slide" || undefined}
        style={
          layout === "collage" ? { flexGrow: imageRatio(image) } : undefined
        }
      >
        {onImageClick ? (
          <button
            type="button"
            className={styles.select}
            aria-label={`${imageIndex + 1}번째 사진 선택`}
            onClick={() => onImageClick(imageIndex)}
          >
            {content}
          </button>
        ) : (
          content
        )}
        {onCoverClick && onRemoveClick && (
          <ImagePhotoActions
            active={activeCover}
            coverLabel={`${imageIndex + 1}번째 사진을 대표 이미지로 설정`}
            removeLabel={`${imageIndex + 1}번째 사진 삭제`}
            onCover={() => onCoverClick(imageIndex)}
            onRemove={() => onRemoveClick(imageIndex)}
          />
        )}
      </span>
    );
  };

  return (
    <span
      ref={groupRef}
      data-slot="image-group"
      className={`${styles.group} ${className}`}
      data-layout={layout}
      data-image-caption={caption || undefined}
      style={
        slideHeight
          ? ({ "--slide-height": `${slideHeight}px` } as CSSProperties)
          : undefined
      }
    >
      <span
        ref={viewportRef}
        className={styles.images}
        onScroll={layout === "slide" ? syncScrollMetrics : undefined}
      >
        {layout === "collage"
          ? collageRows.map((row) => (
              <span className={styles.row} key={row[0]}>
                {row.map(renderItem)}
              </span>
            ))
          : images.map((_, imageIndex) => renderItem(imageIndex))}
      </span>
      {layout === "slide" && (
        <>
          <span className={styles.navigation}>
            <button
              type="button"
              aria-label="이전 사진"
              disabled={!scrollMetrics.canScrollPrev}
              onClick={() => navigate(-1)}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="다음 사진"
              disabled={!scrollMetrics.canScrollNext}
              onClick={() => navigate(1)}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </span>
          {scrollMetrics.scrollable && (
            <span className={styles.progress} aria-hidden="true">
              <span style={{ width: `${scrollMetrics.progress}%` }} />
            </span>
          )}
          <span className={styles.srOnly} aria-live="polite">
            {scrollMetrics.activeIndex + 1} / {images.length}
          </span>
        </>
      )}
      {caption && <span className="markdown-image-caption">{caption}</span>}
    </span>
  );
}
