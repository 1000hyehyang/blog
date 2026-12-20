import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("site URL", () => {
  it("sets security headers everywhere and only adds noindex on previews", async () => {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ];
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await nextConfig.headers!()).toEqual([
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ]);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await nextConfig.headers!()).toEqual([
      { source: "/:path*", headers: securityHeaders },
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

  it("registers Notice as a hidden category excluded from public category pages and navigation", async () => {
    const { getCategoryNavigation, getPublicCategories, getPublicCategory } =
      await import("./site");

    expect(getCategoryNavigation("notice")).toMatchObject({
      category: "notice",
      label: "Notice",
      hidden: true,
    });
    expect(getPublicCategory("notice")).toBeUndefined();
    expect(
      getPublicCategories().some((item) => item.category === "notice"),
    ).toBe(false);
  });
});
