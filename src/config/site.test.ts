import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("site URL", () => {
  it("sets nosniff everywhere and only adds noindex on previews", async () => {
    const nosniff = { key: "X-Content-Type-Options", value: "nosniff" };
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await nextConfig.headers!()).toEqual([
      {
        source: "/:path*",
        headers: [nosniff, { key: "X-Robots-Tag", value: "noindex" }],
      },
    ]);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await nextConfig.headers!()).toEqual([
      { source: "/:path*", headers: [nosniff] },
    ]);
  });
  it("removes trailing slashes from the configured URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://blog.example.com///");

    const { siteConfig } = await import("./site");

    expect(siteConfig.url).toBe("https://blog.example.com");
  });

  it("uses the public domain when the configured URL is empty", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    const { siteConfig } = await import("./site");

    expect(siteConfig.url).toBe("https://blog.1000hyehyang.me");
  });

  it("registers Notice as a category while excluding it from the header navigation", async () => {
    const { getCategoryNavigation, getHeaderNavigation } =
      await import("./site");

    expect(getCategoryNavigation("notice")).toMatchObject({
      category: "notice",
      label: "Notice",
      showInNavigation: false,
    });
    expect(
      getHeaderNavigation().some((item) => item.category === "notice"),
    ).toBe(false);
  });
});
