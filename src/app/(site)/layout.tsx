import type { ReactNode } from "react";

import { GoogleAnalytics } from "@/components/layout/google-analytics";
import { SiteFrame } from "@/components/layout/site-frame";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <SiteFrame>
      {children}
      <GoogleAnalytics />
    </SiteFrame>
  );
}
