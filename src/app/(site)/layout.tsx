import type { ReactNode } from "react";

import { GoogleAnalytics } from "@/components/layout/google-analytics";
import { SiteFrame } from "@/components/layout/site-frame";
import { PostNavigation } from "@/features/post/post-navigation";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <SiteFrame>
      <PostNavigation>{children}</PostNavigation>
      <GoogleAnalytics />
    </SiteFrame>
  );
}
