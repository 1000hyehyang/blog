import {
  Suspense,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Element } from "hast";
import ReactMarkdown, { type Components } from "react-markdown";

import { CopyCodeButton } from "@/components/copy-code-button";
import { ExternalLinkPreview } from "@/features/post/external-link-preview";
import { YouTubeEmbed } from "@/features/post/youtube-embed";
import { type MarkdownHeadingLevel, toBodyHeadingLevel } from "@/lib/content";
import { parseExternalHttpUrl } from "@/lib/link-preview";
import {
  getMarkdownCodeLanguage,
  highlightMarkdownCode,
} from "@/lib/markdown-code";
import { getStandaloneExternalUrl } from "@/lib/markdown-link";
import { markdownPlugins } from "@/lib/markdown-plugins";
import { rehypeContentLayout } from "@/lib/markdown-layout";
import { parseYouTubeUrl } from "@/lib/youtube";
import { hasImageSettings, readImageMetadata } from "@/lib/image-metadata";
import { readImageGroup } from "@/lib/image-group";
import { ImageGroupDisplay } from "./image-group";
import { ImageViewer } from "./image-viewer";

function createHeading(level: MarkdownHeadingLevel) {
  return function MarkdownHeading({ children, id }: ComponentProps<"h2">) {
    const Tag = `h${toBodyHeadingLevel(level)}` as const;

    return (
      <Tag id={id} className={`markdown-heading markdown-heading--${level}`}>
        {children}
      </Tag>
    );
  };
}

function isBlockCode(className?: string, children?: ReactNode) {
  return (
    className?.startsWith("language-") || String(children ?? "").includes("\n")
  );
}

function MarkdownParagraph({
  node,
  children,
}: {
  node?: Element;
  children?: ReactNode;
}) {
  const externalUrl = getStandaloneExternalUrl(node);
  if (!externalUrl) {
    const image = node?.children.some(
      (child) =>
        child.type === "element" &&
        (child.tagName === "img" ||
          (child.tagName === "a" &&
            child.children.some(
              (item) => item.type === "element" && item.tagName === "img",
            ))),
    );
    return (
      <p className={image ? "content-image-block" : undefined}>
        {children === "\u00a0" ? null : children}
      </p>
    );
  }

  const youtubeVideo = parseYouTubeUrl(externalUrl);
  if (youtubeVideo) {
    return (
      <div className="standalone-link-widget">
        <Suspense
          fallback={
            <div
              className="youtube-player"
              aria-busy="true"
              aria-label="미리보기 불러오는 중"
            />
          }
        >
          <YouTubeEmbed video={youtubeVideo} />
        </Suspense>
      </div>
    );
  }

  return (
    <ExternalLinkPreview href={externalUrl} fallback={<p>{children}</p>} />
  );
}

function MarkdownLink({
  href,
  children,
  node,
  ...props
}: ComponentProps<"a"> & { node?: Element }) {
  void node;
  const external = href ? Boolean(parseExternalHttpUrl(href)) : false;

  return (
    <a
      {...props}
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
    >
      {children}
    </a>
  );
}

function MarkdownImage({ src, alt, title }: ComponentProps<"img">) {
  const group = readImageGroup(title);
  if (group && group.images[0].src === src)
    return (
      <ImageGroupDisplay
        className="markdown-image-group"
        images={group.images}
        layout={group.layout}
        caption={group.caption}
      />
    );
  const settings = readImageMetadata(title);
  const image = (
    <img
      className="markdown-image"
      src={src ?? ""}
      alt={alt ?? ""}
      title={settings.title ?? undefined}
      data-image-caption={settings.caption || undefined}
      width={settings.dimensions?.width}
      height={settings.dimensions?.height}
      loading="lazy"
    />
  );
  if (!hasImageSettings(settings)) return image;
  return (
    <span
      className="markdown-image-frame"
      data-align={settings.align}
      data-width={settings.width}
      style={{ "--image-width": `${settings.width}%` } as CSSProperties}
    >
      {image}
      {settings.caption && (
        <span className="markdown-image-caption">{settings.caption}</span>
      )}
    </span>
  );
}

async function cachedHighlightedHtml(
  code: string,
  language: NonNullable<ReturnType<typeof getMarkdownCodeLanguage>>,
) {
  "use cache: remote";
  return highlightMarkdownCode(code, language);
}

async function HighlightedCode({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const code = String(children ?? "").replace(/\n$/, "");

  if (!isBlockCode(className, children)) {
    return <code className="markdown-inline-code">{children}</code>;
  }

  const language = getMarkdownCodeLanguage(className);
  const highlightedHtml = language?.shikiLanguage
    ? await cachedHighlightedHtml(code, language)
    : null;

  return (
    <div className="markdown-code-block group">
      {language ? (
        <div className="markdown-code-header">
          <span className="markdown-code-language">{language.label}</span>
          <CopyCodeButton code={code} placement="header" />
        </div>
      ) : (
        <CopyCodeButton code={code} />
      )}
      {highlightedHtml ? (
        <div dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
      ) : (
        <pre>
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

const markdownComponents = {
  p: MarkdownParagraph,
  table: ({ children }) => (
    <div className="tableWrapper">
      <table>{children}</table>
    </div>
  ),
  th: ({ children, style }) => (
    <th style={style}>
      <p>{children}</p>
    </th>
  ),
  td: ({ children, style }) => (
    <td style={style}>
      <p>{children}</p>
    </td>
  ),
  pre: ({ children }) => <>{children}</>,
  code: HighlightedCode,
  h1: createHeading(1),
  h2: createHeading(2),
  h3: createHeading(3),
  h4: createHeading(4),
  h5: createHeading(5),
  h6: createHeading(6),
  a: MarkdownLink,
  img: MarkdownImage,
} satisfies Components;

export function MarkdownContent({ source }: { source: string }) {
  return (
    <ImageViewer>
      <ReactMarkdown
        remarkPlugins={markdownPlugins}
        rehypePlugins={[rehypeContentLayout]}
        components={markdownComponents}
      >
        {source}
      </ReactMarkdown>
    </ImageViewer>
  );
}
