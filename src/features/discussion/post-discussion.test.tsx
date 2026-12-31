import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PostDiscussion } from "./post-discussion";

const originalIntersectionObserver = window.IntersectionObserver;
const originalFetch = globalThis.fetch;

type MockObserverInstance = {
  callback: IntersectionObserverCallback;
  disconnect: ReturnType<typeof vi.fn<() => void>>;
};

let observers: MockObserverInstance[] = [];

beforeEach(() => {
  observers = [];

  class ControllableObserver {
    private readonly instance: MockObserverInstance;

    constructor(callback: IntersectionObserverCallback) {
      this.instance = { callback, disconnect: vi.fn<() => void>() };
      observers.push(this.instance);
    }

    observe() {}
    unobserve() {}
    disconnect() {
      this.instance.disconnect();
    }
  }

  window.IntersectionObserver =
    ControllableObserver as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  cleanup();
  window.IntersectionObserver = originalIntersectionObserver;
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("PostDiscussion", () => {
  it("loads comments when IntersectionObserver delivers a multi-entry batch containing an intersecting entry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          likes: 3,
          liked: false,
          admin: false,
          count: 0,
          comments: [],
          page: 1,
          pages: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock;

    render(<PostDiscussion postId="post-1" />);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(observers).toHaveLength(1);

    observers[0].callback(
      [
        { isIntersecting: false } as IntersectionObserverEntry,
        { isIntersecting: true } as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );

    await waitFor(() => {
      expect(screen.getByRole("form", { name: "댓글 작성" })).toBeVisible();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
  });

  it("retries immediately on user click without waiting for another intersection event", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "일시적 오류" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            likes: 1,
            liked: false,
            admin: false,
            count: 0,
            comments: [],
            page: 1,
            pages: 0,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    globalThis.fetch = fetchMock;

    render(<PostDiscussion postId="post-2" />);

    observers[0].callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );

    const retryButton = await screen.findByRole("button", {
      name: "다시 시도",
    });
    expect(observers).toHaveLength(1);

    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByRole("form", { name: "댓글 작성" })).toBeVisible();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(observers).toHaveLength(1);
  });

  it("does not register a 60s timestamp timer before comments exist", () => {
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    globalThis.fetch = vi.fn();

    render(<PostDiscussion postId="post-3" />);

    expect(setIntervalSpy).not.toHaveBeenCalled();
  });
});
