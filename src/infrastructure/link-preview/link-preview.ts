import "server-only";

import { lookup } from "node:dns/promises";

import { cacheLife, cacheTag } from "next/cache";
import { Agent, fetch as undiciFetch } from "undici";

import { siteConfig } from "@/config/site";
import { getPostSummary } from "@/infrastructure/github/posts";
import {
  ALLOWED_LINK_PREVIEW_IMAGE_TYPES,
  detectLinkPreviewImageType,
  isAllowedLinkPreviewImageType,
  isNonPublicIpAddress,
  parseExternalHttpUrl,
  parseLinkPreviewHtml,
  type AllowedLinkPreviewImageType,
  type LinkPreviewMetadata,
} from "@/lib/link-preview";
import { readLimitedResponseText } from "@/lib/limited-response";
import { previewImageSource } from "@/lib/link-preview-signature";

const CACHE_SECONDS = 24 * 60 * 60;
const FAILURE_CACHE_REVALIDATE_SECONDS = 10 * 60;
const FAILURE_CACHE_EXPIRE_SECONDS = 60 * 60;
const METADATA_FETCH_TIMEOUT_MS = 2_500;
const IMAGE_FETCH_TIMEOUT_MS = 5_000;
const MAX_HTML_BYTES = 512 * 1_024;
const MAX_IMAGE_BYTES = 5 * 1_024 * 1_024;
const MAX_REDIRECTS = 3;
const IMAGE_ACCEPT_HEADER = ALLOWED_LINK_PREVIEW_IMAGE_TYPES.join(",");
const GENERIC_IMAGE_FALLBACK_TYPES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
]);

type LinkPreview = LinkPreviewMetadata & {
  url: string;
  hostname: string;
  imageSrc?: string;
};

async function resolvePublicDestinations(url: URL) {
  const parsed = parseExternalHttpUrl(url.href);
  if (!parsed) throw new Error("Unsupported link preview URL");

  const addresses = await lookup(parsed.hostname, {
    all: true,
    verbatim: true,
  });

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => isNonPublicIpAddress(address))
  ) {
    throw new Error("Link preview resolved to a non-public address");
  }

  return addresses;
}

async function fetchPublicResponse(
  initialUrl: URL,
  accept: string,
  timeoutMs: number,
): Promise<{
  response: Response;
  finalUrl: URL;
  close: () => Promise<void>;
}> {
  let currentUrl = initialUrl;
  const signal = AbortSignal.timeout(timeoutMs);

  for (
    let redirectCount = 0;
    redirectCount <= MAX_REDIRECTS;
    redirectCount += 1
  ) {
    const destinations = await resolvePublicDestinations(currentUrl);
    const dispatcher = new Agent({
      connect: {
        lookup(_hostname, options, callback) {
          if (options.all) callback(null, destinations);
          else callback(null, destinations[0].address, destinations[0].family);
        },
      },
    });
    let response: Response;

    try {
      response = (await undiciFetch(currentUrl, {
        headers: {
          accept,
          "user-agent": "ych-blog-link-preview/1.0",
        },
        redirect: "manual",
        signal,
        dispatcher,
      })) as unknown as Response;
    } catch (error) {
      await dispatcher.close();
      throw error;
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      await dispatcher.close();

      if (!location || redirectCount === MAX_REDIRECTS) {
        throw new Error("Link preview exceeded the redirect limit");
      }

      currentUrl = new URL(location, currentUrl);
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel();
      await dispatcher.close();
      throw new Error(`Link preview returned ${response.status}`);
    }

    return {
      response,
      finalUrl: currentUrl,
      close: () => dispatcher.close(),
    };
  }

  throw new Error("Link preview could not follow redirects");
}

async function fetchPublicHtml(
  initialUrl: URL,
): Promise<{ html: string; finalUrl: URL }> {
  const { response, finalUrl, close } = await fetchPublicResponse(
    initialUrl,
    "text/html,application/xhtml+xml",
    METADATA_FETCH_TIMEOUT_MS,
  );

  try {
    const contentType =
      response.headers.get("content-type")?.toLowerCase() ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("xhtml")) {
      await response.body?.cancel();
      throw new Error("Link preview response was not HTML");
    }

    return {
      html: await readLimitedResponseText(response, MAX_HTML_BYTES, true),
      finalUrl,
    };
  } finally {
    await close();
  }
}

async function readLimitedBytes(
  response: Response,
  maximumBytes: number,
): Promise<ArrayBuffer> {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > maximumBytes) {
    await response.body?.cancel();
    throw new Error("Link preview image was too large");
  }

  if (!response.body) return new ArrayBuffer(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      byteLength += value.byteLength;
      if (byteLength > maximumBytes) {
        throw new Error("Link preview image was too large");
      }

      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes.buffer;
}

async function loadRemoteMetadata(url: string): Promise<LinkPreviewMetadata> {
  "use cache: remote";
  cacheLife({
    stale: 30,
    revalidate: CACHE_SECONDS,
    expire: CACHE_SECONDS * 7,
  });
  const initialUrl = parseExternalHttpUrl(url);
  if (!initialUrl) return {};

  if (initialUrl.origin === new URL(siteConfig.url).origin) {
    cacheTag("posts");
    const match = initialUrl.pathname.match(/^\/([^/]+)\/?$/);
    const post = match
      ? await getPostSummary(decodeURIComponent(match[1]))
      : null;

    if (post?.published) {
      return {
        title: post.title,
        description: post.excerpt,
        image: post.coverImage.src || undefined,
        icon: new URL("/favicon.ico", siteConfig.url).href,
        siteName: siteConfig.name,
      };
    }
  }

  try {
    const { html, finalUrl } = await fetchPublicHtml(initialUrl);
    return parseLinkPreviewHtml(html, finalUrl);
  } catch {
    cacheLife({
      stale: 30,
      revalidate: FAILURE_CACHE_REVALIDATE_SECONDS,
      expire: FAILURE_CACHE_EXPIRE_SECONDS,
    });
    console.warn("[link-preview] Failed to load metadata.");
    return {};
  }
}

export async function getLinkPreview(
  value: string,
): Promise<LinkPreview | null> {
  const url = parseExternalHttpUrl(value);
  if (!url) return null;

  const fallback: LinkPreview = {
    url: url.href,
    hostname: url.hostname,
    title: url.hostname,
    icon: new URL("/favicon.ico", url).href,
  };

  try {
    const metadata = await loadRemoteMetadata(url.href);
    return {
      ...fallback,
      ...metadata,
      imageSrc: previewImageSource(metadata.image),
      icon: metadata.icon ?? fallback.icon,
    };
  } catch {
    console.warn("[link-preview] Failed to load metadata.");
    return fallback;
  }
}

export async function fetchLinkPreviewImage(
  value: string,
): Promise<{ body: ArrayBuffer; contentType: AllowedLinkPreviewImageType }> {
  const url = parseExternalHttpUrl(value);
  if (!url) throw new Error("Unsupported link preview image URL");

  const { response, close } = await fetchPublicResponse(
    url,
    IMAGE_ACCEPT_HEADER,
    IMAGE_FETCH_TIMEOUT_MS,
  );

  try {
    const headerContentType =
      response.headers
        .get("content-type")
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase() ?? "";

    const hasAllowedHeader = isAllowedLinkPreviewImageType(headerContentType);
    if (
      !hasAllowedHeader &&
      !GENERIC_IMAGE_FALLBACK_TYPES.has(headerContentType)
    ) {
      await response.body?.cancel();
      throw new Error("Link preview returned an unsupported image type");
    }

    const body = await readLimitedBytes(response, MAX_IMAGE_BYTES);
    const contentType = hasAllowedHeader
      ? headerContentType
      : detectLinkPreviewImageType(new Uint8Array(body));

    if (!contentType) {
      throw new Error("Link preview returned an unsupported image type");
    }

    return {
      body,
      contentType,
    };
  } finally {
    await close();
  }
}
