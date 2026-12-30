import type { ReactNode } from "react";

import { getLinkPreview } from "@/infrastructure/link-preview/link-preview";
import { LinkPreviewCard } from "./link-preview-card";

type ExternalLinkPreviewProps = {
  href: string;
  fallback?: ReactNode;
};

export async function ExternalLinkPreview({
  href,
  fallback = null,
}: ExternalLinkPreviewProps) {
  const preview = await getLinkPreview(href);
  if (!preview) return fallback;

  return (
    <div className="standalone-link-widget">
      <LinkPreviewCard preview={preview} />
    </div>
  );
}
