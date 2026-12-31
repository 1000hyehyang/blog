const REVEAL_OFFSET_Y_PX = -28;
const REVEAL_DURATION_MS = 550;
const REVEAL_STAGGER_MS = 80;
// Exact cubic-bezier equivalent of quadratic ease-out (GSAP power2.out).
const REVEAL_EASING = "cubic-bezier(0.333, 0.667, 0.667, 1)";
const REVEAL_VIEWPORT_TRIGGER_RATIO = 0.88;
const REVEAL_ROOT_MARGIN = "0px 0px -12% 0px";

const HIDDEN_TRANSFORM = `translateY(${REVEAL_OFFSET_Y_PX}px)`;
const VISIBLE_TRANSFORM = "translateY(0px)";

type Cleanup = () => void;

type RevealOptions = {
  staggerMs?: number;
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function showElement(element: HTMLElement): void {
  element.style.opacity = "1";
  element.style.visibility = "visible";
  element.style.transform = VISIBLE_TRANSFORM;
}

function hideElement(element: HTMLElement): void {
  element.style.opacity = "0";
  element.style.visibility = "hidden";
  element.style.transform = HIDDEN_TRANSFORM;
}

function clearElementStyles(element: HTMLElement): void {
  element.style.opacity = "";
  element.style.visibility = "";
  element.style.transform = "";
}

function showElements(elements: readonly HTMLElement[]): void {
  for (const element of elements) {
    showElement(element);
  }
}

function hideElements(elements: readonly HTMLElement[]): void {
  for (const element of elements) {
    hideElement(element);
  }
}

function clearElementsStyles(elements: readonly HTMLElement[]): void {
  for (const element of elements) {
    clearElementStyles(element);
  }
}

function animateReveal(
  elements: readonly HTMLElement[],
  staggerMs: number,
): Cleanup {
  const activeAnimations: Animation[] = [];
  let cancelled = false;

  elements.forEach((element, index) => {
    if (typeof element.animate !== "function") {
      showElement(element);
      return;
    }

    const animation = element.animate(
      [
        {
          opacity: 0,
          transform: HIDDEN_TRANSFORM,
          visibility: "visible",
        },
        {
          opacity: 1,
          transform: VISIBLE_TRANSFORM,
          visibility: "visible",
        },
      ],
      {
        duration: REVEAL_DURATION_MS,
        delay: index * staggerMs,
        easing: REVEAL_EASING,
        fill: "both",
      },
    );

    activeAnimations.push(animation);

    const commitFinalStyles = () => {
      if (cancelled) return;
      showElement(element);
      animation.cancel();
    };

    animation.addEventListener("finish", commitFinalStyles, { once: true });
  });

  return () => {
    cancelled = true;
    for (const animation of activeAnimations) {
      animation.cancel();
    }
  };
}

function hasPassedTriggerLine(trigger: Element): boolean {
  const viewportHeight = window.innerHeight;
  if (viewportHeight <= 0) return true;
  const rect = trigger.getBoundingClientRect();
  return rect.top <= viewportHeight * REVEAL_VIEWPORT_TRIGGER_RATIO;
}

function observeScrollTrigger(
  trigger: Element,
  onTrigger: () => void,
): Cleanup {
  if (typeof IntersectionObserver === "undefined") {
    onTrigger();
    return () => {};
  }

  let triggered = false;
  const observers: IntersectionObserver[] = [];

  const disconnectAll = () => {
    for (const observer of observers) {
      observer.disconnect();
    }
    observers.length = 0;
  };

  const fire = () => {
    if (triggered) return;
    triggered = true;
    disconnectAll();
    onTrigger();
  };

  // Primary trigger: matches the original "top 88%" viewport threshold regardless of layout shifts above.
  const triggerObserver = new IntersectionObserver(
    (entries) => {
      const reached = entries.some((entry) => {
        if (entry.isIntersecting) return true;
        const limit =
          entry.rootBounds?.bottom ??
          window.innerHeight * REVEAL_VIEWPORT_TRIGGER_RATIO;
        return entry.boundingClientRect.top <= limit;
      });
      if (reached) fire();
    },
    { rootMargin: REVEAL_ROOT_MARGIN, threshold: 0 },
  );
  triggerObserver.observe(trigger);
  observers.push(triggerObserver);

  // Bottom-of-page fallback: guarantees short elements near the end of the page still reveal
  // once completely inside the viewport even if their top edge never crosses the 88% line.
  const fullVisibilityObserver = new IntersectionObserver(
    (entries) => {
      if (
        entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.99,
        )
      ) {
        fire();
      }
    },
    { threshold: 1 },
  );
  fullVisibilityObserver.observe(trigger);
  observers.push(fullVisibilityObserver);

  return disconnectAll;
}

function revealOnMount(
  elements: readonly HTMLElement[],
  staggerMs = REVEAL_STAGGER_MS,
): Cleanup {
  if (!elements.length) return () => {};
  hideElements(elements);
  const stopAnimation = animateReveal(elements, staggerMs);
  return () => {
    stopAnimation();
    clearElementsStyles(elements);
  };
}

function revealOnScroll(
  trigger: Element,
  elements: readonly HTMLElement[],
  options?: RevealOptions,
): Cleanup {
  if (!elements.length) return () => {};

  const staggerMs = options?.staggerMs ?? REVEAL_STAGGER_MS;
  // Measure before applying the hidden Y offset so trigger === element is evaluated at its true layout position.
  const revealImmediately = hasPassedTriggerLine(trigger);
  hideElements(elements);

  let stopAnimation: Cleanup | null = null;
  let stopObserving: Cleanup = () => {};

  if (revealImmediately) {
    stopAnimation = animateReveal(elements, staggerMs);
  } else {
    stopObserving = observeScrollTrigger(trigger, () => {
      stopAnimation = animateReveal(elements, staggerMs);
    });
  }

  return () => {
    stopObserving();
    stopAnimation?.();
    clearElementsStyles(elements);
  };
}

export function setupCardGridReveal(grid: HTMLElement): Cleanup {
  const cards = Array.from(
    grid.querySelectorAll<HTMLElement>("[data-post-card]"),
  );
  if (!cards.length) return () => {};

  if (prefersReducedMotion()) {
    showElements(cards);
    return () => {};
  }

  return revealOnScroll(grid, cards);
}

export function setupDetailPageReveal(root: HTMLElement): Cleanup {
  const allRevealElements = Array.from(
    root.querySelectorAll<HTMLElement>("[data-reveal]"),
  );
  if (!allRevealElements.length) return () => {};

  if (prefersReducedMotion()) {
    showElements(allRevealElements);
    return () => {};
  }

  const cleanups: Cleanup[] = [];

  const mountElements = Array.from(
    root.querySelectorAll<HTMLElement>("[data-reveal='mount']"),
  );
  if (mountElements.length) {
    cleanups.push(revealOnMount(mountElements));
  }

  const scrollElements = Array.from(
    root.querySelectorAll<HTMLElement>("[data-reveal='scroll']"),
  );
  for (const element of scrollElements) {
    cleanups.push(revealOnScroll(element, [element], { staggerMs: 0 }));
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}
