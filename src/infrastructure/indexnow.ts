import "server-only";
import { after } from "next/server";
import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/seo";

export const indexNowKey = "d0e4cd59b22b2e1088170c6fa29be7f8";
const endpoint = "https://searchadvisor.naver.com/indexnow";

export function notifyIndexNow(postId: string) {
  if (process.env.VERCEL_ENV !== "production" || process.env.BLOG_E2E === "1")
    return;

  after(() => submitUrl(absoluteUrl(routes.post(postId))));
}

async function submitUrl(url: string) {
  const submission = {
    host: new URL(siteConfig.url).host,
    key: indexNowKey,
    keyLocation: absoluteUrl("/indexnow.txt"),
    urlList: [url],
  };

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(submission),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok)
      console.warn("[IndexNow] Submission rejected", url, response.status);
  } catch (error) {
    console.warn("[IndexNow] Submission failed", url, error);
  }
}
