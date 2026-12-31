import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setupCardGridReveal, setupDetailPageReveal } from "./reveal";

type ObserverRecord = {
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  targets: Element[];
  disconnect: ReturnType<typeof vi.fn<() => void>>;
};

const originalMatchMedia = window.matchMedia;
const originalIntersectionObserver = window.IntersectionObserver;
const originalInnerHeight = window.innerHeight;
const originalAnimate = HTMLElement.prototype.animate;

let observerRecords: ObserverRecord[] = [];

function setReducedMotion(reduced: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduced && query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function installControllableObservers() {
  observerRecords = [];

  class ControllableIntersectionObserver {
    private readonly record: ObserverRecord;

    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      this.record = {
        callback,
        options,
        targets: [],
        disconnect: vi.fn<() => void>(),
      };
      observerRecords.push(this.record);
    }

    observe(target: Element) {
      this.record.targets.push(target);
    }

    unobserve() {}

    disconnect() {
      this.record.disconnect();
    }
  }

  window.IntersectionObserver =
    ControllableIntersectionObserver as unknown as typeof IntersectionObserver;
}

function mockElementTop(element: Element, top: number, height = 200) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    top,
    bottom: top + height,
    left: 0,
    right: 360,
    width: 360,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  });
}

function createFakeAnimation() {
  const listeners = new Set<() => void>();
  const animation = {
    cancel: vi.fn(),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "finish") listeners.add(listener);
    }),
    finish() {
      for (const listener of listeners) listener();
    },
  };
  return animation;
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    writable: true,
    value: 844,
  });
  setReducedMotion(false);
  installControllableObservers();
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  window.IntersectionObserver = originalIntersectionObserver;
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    writable: true,
    value: originalInnerHeight,
  });
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    writable: true,
    value: originalAnimate,
  });
  vi.restoreAllMocks();
});

describe("reveal", () => {
  it("shows elements immediately without observers when reduced motion is enabled", () => {
    setReducedMotion(true);
    const grid = document.createElement("div");
    const card = document.createElement("div");
    card.setAttribute("data-post-card", "");
    grid.append(card);
    document.body.append(grid);
    mockElementTop(grid, 2400);

    const cleanup = setupCardGridReveal(grid);

    expect(observerRecords).toHaveLength(0);
    expect(card.style.opacity).toBe("1");
    expect(card.style.visibility).toBe("visible");
    expect(card.style.transform).toBe("translateY(0px)");

    cleanup();
  });

  it("hides below-the-fold cards and animates them with stagger when entering the viewport", () => {
    const animations: ReturnType<typeof createFakeAnimation>[] = [];
    const animateSpy = vi.fn<HTMLElement["animate"]>(() => {
      const animation = createFakeAnimation();
      animations.push(animation);
      return animation as unknown as Animation;
    });
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      writable: true,
      value: animateSpy,
    });

    const grid = document.createElement("div");
    const first = document.createElement("div");
    const second = document.createElement("div");
    first.setAttribute("data-post-card", "");
    second.setAttribute("data-post-card", "");
    grid.append(first, second);
    document.body.append(grid);
    mockElementTop(grid, 3000);

    const cleanup = setupCardGridReveal(grid);

    expect(first.style.opacity).toBe("0");
    expect(first.style.visibility).toBe("hidden");
    expect(observerRecords).toHaveLength(2);
    expect(observerRecords[0].options).toEqual({
      rootMargin: "0px 0px -12% 0px",
      threshold: 0,
    });
    expect(observerRecords[1].options).toEqual({ threshold: 1 });

    observerRecords[0].callback(
      [
        {
          isIntersecting: true,
          intersectionRatio: 0.2,
          boundingClientRect: { top: 700 } as DOMRectReadOnly,
          rootBounds: { bottom: 742 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    expect(observerRecords[0].disconnect).toHaveBeenCalledTimes(1);
    expect(observerRecords[1].disconnect).toHaveBeenCalledTimes(1);
    expect(animateSpy).toHaveBeenCalledTimes(2);
    expect(animateSpy.mock.calls[0][1]).toMatchObject({
      duration: 550,
      delay: 0,
    });
    expect(animateSpy.mock.calls[1][1]).toMatchObject({
      duration: 550,
      delay: 80,
    });

    animations.forEach((animation) => animation.finish());
    expect(first.style.opacity).toBe("1");
    expect(first.style.visibility).toBe("visible");
    expect(first.style.transform).toBe("translateY(0px)");
    expect(second.style.opacity).toBe("1");

    cleanup();
    expect(first.style.opacity).toBe("");
    expect(first.style.visibility).toBe("");
  });

  it("reveals bottom-of-page elements via the full-visibility fallback even if top stays below 88%", () => {
    const root = document.createElement("div");
    const section = document.createElement("section");
    section.setAttribute("data-reveal", "scroll");
    root.append(section);
    document.body.append(root);
    mockElementTop(section, 2500, 80);

    const cleanup = setupDetailPageReveal(root);
    expect(section.style.opacity).toBe("0");

    observerRecords[1].callback(
      [
        {
          isIntersecting: true,
          intersectionRatio: 1,
          boundingClientRect: { top: 760 } as DOMRectReadOnly,
          rootBounds: { bottom: 844 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    expect(section.style.opacity).toBe("1");
    expect(section.style.visibility).toBe("visible");
    expect(observerRecords[0].disconnect).toHaveBeenCalledTimes(1);
    expect(observerRecords[1].disconnect).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it("reveals scroll elements that have already passed above the viewport (e.g. hash jumps)", () => {
    const root = document.createElement("div");
    const body = document.createElement("div");
    body.setAttribute("data-reveal", "scroll");
    root.append(body);
    document.body.append(root);
    mockElementTop(body, 1500, 400);

    const cleanup = setupDetailPageReveal(root);
    expect(body.style.opacity).toBe("0");

    observerRecords[0].callback(
      [
        {
          isIntersecting: false,
          intersectionRatio: 0,
          boundingClientRect: { top: -600 } as DOMRectReadOnly,
          rootBounds: { bottom: 742 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    expect(body.style.opacity).toBe("1");
    expect(body.style.visibility).toBe("visible");

    cleanup();
  });

  it("reveals above-the-fold scroll elements and mount elements immediately", () => {
    const root = document.createElement("div");
    const mount = document.createElement("div");
    mount.setAttribute("data-reveal", "mount");
    const body = document.createElement("div");
    body.setAttribute("data-reveal", "scroll");
    root.append(mount, body);
    document.body.append(root);
    mockElementTop(body, 320, 1200);

    const cleanup = setupDetailPageReveal(root);

    expect(observerRecords).toHaveLength(0);
    expect(mount.style.opacity).toBe("1");
    expect(body.style.opacity).toBe("1");

    cleanup();
  });
});
