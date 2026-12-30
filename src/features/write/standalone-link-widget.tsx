"use client";

import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { ReactWidgetRenderer } from "@tiptap/react";
import { useEffect, useState } from "react";

import {
  LinkPreviewCard,
  type LinkPreviewCardData,
} from "@/features/post/link-preview-card";
import { YouTubePlayer } from "@/features/post/youtube-player";
import { parseExternalHttpUrl } from "@/lib/link-preview";
import { parseYouTubeUrl } from "@/lib/youtube";

function getStandaloneParagraphUrl(node: ProseMirrorNode): URL | null {
  if (node.type.name !== "paragraph" || node.childCount !== 1) return null;
  const text = node.firstChild;
  if (!text?.isText) return null;
  const url = parseExternalHttpUrl(text.textContent.trim());
  if (!url) return null;
  const href = text.marks.find((mark) => mark.type.name === "link")?.attrs.href;
  if (href && parseExternalHttpUrl(href)?.href !== url.href) return null;
  return url;
}

function LinkPreviewWidget({ url }: { url: string }) {
  const parsed = new URL(url);
  const [preview, setPreview] = useState<LinkPreviewCardData>({
    url,
    hostname: parsed.hostname,
    title: parsed.hostname,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/write/link-preview?${new URLSearchParams({ url })}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: LinkPreviewCardData | null) => {
        if (data && !controller.signal.aborted) setPreview(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [url]);

  return <LinkPreviewCard preview={preview} />;
}

function StandaloneLinkWidget({ url }: { url: string }) {
  const video = parseYouTubeUrl(url);
  return (
    <div contentEditable={false}>
      {video ? (
        <YouTubePlayer video={video} />
      ) : (
        <LinkPreviewWidget url={url} />
      )}
    </div>
  );
}

export const StandaloneLinkExtension = Extension.create({
  name: "standaloneLinkWidget",
  addDecorations() {
    return {
      create: ({ editor, state }) => {
        const widgets: ReturnType<typeof ReactWidgetRenderer>[] = [];
        state.doc.descendants((node, pos) => {
          const url = getStandaloneParagraphUrl(node);
          if (!url) return;
          widgets.push(
            ReactWidgetRenderer(StandaloneLinkWidget, {
              editor,
              pos: pos + node.nodeSize,
              key: `${pos}:${url.href}`,
              props: { url: url.href },
              as: "div",
              className: "prose standalone-link-widget",
              side: 1,
              stopEvent: () => true,
              ignoreSelection: true,
            }),
          );
        });
        return widgets;
      },
    };
  },
});
