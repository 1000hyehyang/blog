import { describe, expect, it } from "vitest";

import {
  getHomeSectionDelays,
  getHomeSectionEnterProps,
  HOME_SECTION_ENTER_BASE_DELAY_MS,
  HOME_SECTION_STAGGER_MS,
} from "./home-motion";

describe("home-motion", () => {
  it("공지 유무에 따라 홈 섹션 등장 지연을 순차 계산한다", () => {
    expect(getHomeSectionDelays(false)).toEqual({
      profile: HOME_SECTION_ENTER_BASE_DELAY_MS,
      notice: HOME_SECTION_ENTER_BASE_DELAY_MS + HOME_SECTION_STAGGER_MS,
      featured: HOME_SECTION_ENTER_BASE_DELAY_MS + HOME_SECTION_STAGGER_MS,
    });

    expect(getHomeSectionDelays(true)).toEqual({
      profile: HOME_SECTION_ENTER_BASE_DELAY_MS,
      notice: HOME_SECTION_ENTER_BASE_DELAY_MS + HOME_SECTION_STAGGER_MS,
      featured: HOME_SECTION_ENTER_BASE_DELAY_MS + HOME_SECTION_STAGGER_MS * 2,
    });
  });

  it("enterDelayMs가 있을 때만 data-home-enter 속성과 지연 스타일을 반환한다", () => {
    expect(getHomeSectionEnterProps()).toEqual({});
    expect(getHomeSectionEnterProps(180)).toEqual({
      "data-home-enter": "",
      style: { animationDelay: "180ms" },
    });
  });
});
