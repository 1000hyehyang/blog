const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);
const BLOCKED_HOST_SUFFIXES = [
  ".internal",
  ".lan",
  ".local",
  ".localhost",
] as const;

export const ALLOWED_LINK_PREVIEW_IMAGE_TYPES = [
  "image/avif",
  "image/webp",
  "image/png",
  "image/jpeg",
  "image/gif",
] as const;

export type AllowedLinkPreviewImageType =
  (typeof ALLOWED_LINK_PREVIEW_IMAGE_TYPES)[number];

const ALLOWED_IMAGE_TYPE_SET = new Set<string>(
  ALLOWED_LINK_PREVIEW_IMAGE_TYPES,
);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const MAX_AVIF_FTYP_INSPECT_BYTES = 64;

export function isAllowedLinkPreviewImageType(
  value: string,
): value is AllowedLinkPreviewImageType {
  return ALLOWED_IMAGE_TYPE_SET.has(value);
}

function matchesAscii(
  bytes: Uint8Array,
  offset: number,
  text: string,
): boolean {
  if (offset < 0 || offset + text.length > bytes.length) return false;

  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }

  return true;
}

function isAvifSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !matchesAscii(bytes, 4, "ftyp")) return false;

  const boxSize =
    ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  if (boxSize < 12 || boxSize > bytes.length) return false;

  if (matchesAscii(bytes, 8, "avif") || matchesAscii(bytes, 8, "avis")) {
    return true;
  }

  const inspectLimit = Math.min(boxSize, MAX_AVIF_FTYP_INSPECT_BYTES);
  for (let offset = 16; offset + 4 <= inspectLimit; offset += 4) {
    if (
      matchesAscii(bytes, offset, "avif") ||
      matchesAscii(bytes, offset, "avis")
    ) {
      return true;
    }
  }

  return false;
}

export function detectLinkPreviewImageType(
  bytes: Uint8Array,
): AllowedLinkPreviewImageType | null {
  if (
    bytes.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
  ) {
    return "image/png";
  }

  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (matchesAscii(bytes, 0, "GIF87a") || matchesAscii(bytes, 0, "GIF89a")) {
    return "image/gif";
  }

  if (
    bytes.length >= 12 &&
    matchesAscii(bytes, 0, "RIFF") &&
    matchesAscii(bytes, 8, "WEBP")
  ) {
    return "image/webp";
  }

  if (isAvifSignature(bytes)) {
    return "image/avif";
  }

  return null;
}

export type LinkPreviewMetadata = {
  title?: string;
  description?: string;
  image?: string;
  icon?: string;
  siteName?: string;
};

export function getLinkPreviewImagePath(
  imageUrl: string,
  signature: string,
): string {
  const parameters = new URLSearchParams({ url: imageUrl, signature });
  return `/api/link-preview-image?${parameters}`;
}

type HtmlAttributes = Record<string, string>;

function normalizeHostname(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
}

export function isBlockedHostname(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);

  return (
    normalized === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  );
}

function isNonPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return true;
  }

  const [first, second] = octets;

  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0) ||
    (first === 192 && second === 168) ||
    (first === 192 && second === 0 && octets[2] === 2) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51 && octets[2] === 100) ||
    (first === 203 && second === 0 && octets[2] === 113) ||
    first >= 224
  );
}

function isNonPublicIpv6(address: string): boolean {
  const normalized = normalizeHostname(address).split("%")[0];

  if (
    normalized.startsWith("::") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89a-f]/.test(normalized) ||
    normalized.startsWith("ff") ||
    normalized === "2001:db8" ||
    normalized.startsWith("2001:db8:")
  ) {
    return true;
  }

  return false;
}

export function isNonPublicIpAddress(address: string): boolean {
  const normalized = normalizeHostname(address);
  return normalized.includes(":")
    ? isNonPublicIpv6(normalized)
    : isNonPublicIpv4(normalized);
}

export function parseExternalHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);

    if (
      !ALLOWED_PROTOCOLS.has(url.protocol) ||
      (url.port !== "" &&
        !(
          (url.protocol === "http:" && url.port === "80") ||
          (url.protocol === "https:" && url.port === "443")
        )) ||
      url.username ||
      url.password ||
      isBlockedHostname(url.hostname)
    ) {
      return null;
    }

    const hostname = normalizeHostname(url.hostname);
    if (/^[\d.]+$/.test(hostname) && isNonPublicIpAddress(hostname)) {
      return null;
    }
    if (hostname.includes(":") && isNonPublicIpAddress(hostname)) return null;

    return url;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(value: string): string {
  const namedEntities: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    hellip: "…",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };

  return value.replace(
    /&(?:#(\d+)|#x([\da-f]+)|([a-z][\da-z]+));/gi,
    (entity, decimal: string, hexadecimal: string, named: string) => {
      if (decimal || hexadecimal) {
        const code = decimal
          ? Number(decimal)
          : Number.parseInt(hexadecimal, 16);
        return Number.isInteger(code) &&
          code > 0 &&
          code <= 0x10ffff &&
          !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : "\ufffd";
      }
      return namedEntities[named.toLowerCase()] ?? entity;
    },
  );
}

function normalizeMetadataText(value: string, maxLength: number): string {
  const normalized = decodeHtmlEntities(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized.slice(0, maxLength);
}

function parseAttributes(tag: string): HtmlAttributes {
  const attributes: HtmlAttributes = {};
  const pattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

  for (const match of tag.matchAll(pattern)) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }

  return attributes;
}

function parseMetaContents(html: string): Map<string, string[]> {
  const contents = new Map<string, string[]>();
  for (const tag of html.match(/<meta\s+[^>]*>/gi) ?? []) {
    const attributes = parseAttributes(tag);
    const name = (
      attributes.property ??
      attributes.name ??
      attributes.itemprop ??
      ""
    ).toLowerCase();
    if (!attributes.content) continue;
    const values = contents.get(name) ?? [];
    values.push(attributes.content);
    contents.set(name, values);
  }
  return contents;
}

function findMetaContents(contents: Map<string, string[]>, names: string[]) {
  return names.flatMap((name) => contents.get(name.toLowerCase()) ?? []);
}

function findDocumentTitle(html: string): string | undefined {
  return html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i)?.[1];
}

function findDocumentDescription(html: string): string | undefined {
  for (const match of html.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
    const description = normalizeMetadataText(match[1], 280);
    if (description.length >= 20) return description;
  }

  return undefined;
}

function resolveAssetUrl(
  value: string | undefined,
  pageUrl: URL,
): string | undefined {
  if (!value) return undefined;

  try {
    const resolved = new URL(decodeHtmlEntities(value).trim(), pageUrl);
    return parseExternalHttpUrl(resolved.href)?.href;
  } catch {
    return undefined;
  }
}

function resolveFirstAssetUrl(values: string[], pageUrl: URL) {
  for (const value of values) {
    const resolved = resolveAssetUrl(value, pageUrl);
    if (resolved) return resolved;
  }

  return undefined;
}

function findLinkedAsset(
  html: string,
  pageUrl: URL,
  relation: string,
): string | undefined {
  for (const tag of html.match(/<link\s+[^>]*>/gi) ?? []) {
    const attributes = parseAttributes(tag);
    const relations = (attributes.rel ?? "").toLowerCase().split(/\s+/);

    if (!relations.includes(relation)) continue;

    const resolved = resolveAssetUrl(attributes.href, pageUrl);
    if (resolved) return resolved;
  }

  return undefined;
}

export function parseLinkPreviewHtml(
  html: string,
  pageUrl: URL,
): LinkPreviewMetadata {
  const meta = parseMetaContents(html);
  const rawTitle =
    findMetaContents(meta, ["og:title", "twitter:title"])[0] ??
    findDocumentTitle(html);
  const rawDescription =
    findMetaContents(meta, [
      "og:description",
      "twitter:description",
      "description",
    ])[0] ?? findDocumentDescription(html);
  const title = rawTitle ? normalizeMetadataText(rawTitle, 160) : "";
  const description = rawDescription
    ? normalizeMetadataText(rawDescription, 280)
    : "";
  const rawSiteName = findMetaContents(meta, ["og:site_name"])[0];
  const siteName = rawSiteName ? normalizeMetadataText(rawSiteName, 80) : "";

  return {
    title: title || undefined,
    description: description || undefined,
    image:
      resolveFirstAssetUrl(
        findMetaContents(meta, [
          "og:image:secure_url",
          "og:image:url",
          "og:image",
          "twitter:image:src",
          "twitter:image",
          "image",
        ]),
        pageUrl,
      ) ?? findLinkedAsset(html, pageUrl, "image_src"),
    icon: findLinkedAsset(html, pageUrl, "icon"),
    siteName: siteName || undefined,
  };
}
