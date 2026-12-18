import { SiteFrame } from "@/components/layout/site-frame";
import SiteNotFound from "@/components/layout/site-not-found";

export { missingPageMetadata as metadata } from "@/lib/seo";

export default function NotFound() {
  return (
    <SiteFrame>
      <SiteNotFound />
    </SiteFrame>
  );
}
