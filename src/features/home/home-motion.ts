import type { CSSProperties } from "react";

// Keep above-the-fold sections starting early so Featured LCP is not delayed.
export const HOME_SECTION_ENTER_BASE_DELAY_MS = 120;
export const HOME_SECTION_STAGGER_MS = 60;

type HomeSectionEnterProps = {
  "data-home-enter"?: "";
  style?: CSSProperties;
};

export function getHomeSectionEnterProps(
  enterDelayMs?: number,
): HomeSectionEnterProps {
  if (enterDelayMs === undefined) return {};
  return {
    "data-home-enter": "",
    style: { animationDelay: `${enterDelayMs}ms` },
  };
}

export function getHomeSectionDelays(hasNotices: boolean) {
  const profile = HOME_SECTION_ENTER_BASE_DELAY_MS;
  const notice = profile + HOME_SECTION_STAGGER_MS;
  const featured = (hasNotices ? notice : profile) + HOME_SECTION_STAGGER_MS;
  return { profile, notice, featured };
}
