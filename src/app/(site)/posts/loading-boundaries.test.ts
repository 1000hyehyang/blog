import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("post loading boundaries", () => {
  it("keeps the home fallback from wrapping post details", () => {
    expect(existsSync("src/app/(site)/loading.tsx")).toBe(false);
    expect(existsSync("src/app/(site)/(home)/page.tsx")).toBe(true);
    expect(existsSync("src/app/(site)/(home)/loading.tsx")).toBe(true);
  });

  it("limits route loading to the list so post details render in the initial document", () => {
    expect(existsSync("src/app/(site)/posts/loading.tsx")).toBe(false);
    expect(existsSync("src/app/(site)/posts/(index)/loading.tsx")).toBe(true);
    expect(existsSync("src/app/(site)/[postId]/loading.tsx")).toBe(false);
  });
});
