import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { describe, expect, it } from "vitest";

import { createExcerpt } from "@/lib/content/excerpt";
import { renderFeedHtml } from "@/lib/content/feed-html";
import { extractHeadings } from "@/lib/content/headings";
import { markdownPlugins } from "@/lib/markdown-plugins";

function renderHtml(source: string): string {
  return renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={markdownPlugins}>{source}</ReactMarkdown>,
  );
}

describe("remarkCjkEmphasis", () => {
  it("renders bold text ending with parentheses or quotes before Korean particles", () => {
    expect(renderHtml("여기서 **오미쿠지(おみくじ)**라는 콘텐츠")).toBe(
      "<p>여기서 <strong>오미쿠지(おみくじ)</strong>라는 콘텐츠</p>",
    );
    expect(renderHtml('여기서 **"쌍따옴표"**를 테스트')).toBe(
      "<p>여기서 <strong>&quot;쌍따옴표&quot;</strong>를 테스트</p>",
    );
    expect(renderHtml("여기서 **'홑따옴표'**와 **“스마트”**를 테스트")).toBe(
      "<p>여기서 <strong>&#x27;홑따옴표&#x27;</strong>와 <strong>“스마트”</strong>를 테스트</p>",
    );
  });

  it("renders bold text when a CJK character precedes opening punctuation", () => {
    expect(renderHtml('그**"쌍따옴표"**는 중요하다')).toBe(
      "<p>그<strong>&quot;쌍따옴표&quot;</strong>는 중요하다</p>",
    );
    expect(renderHtml('**"첫번째"**와 그**"두번째"**')).toBe(
      "<p><strong>&quot;첫번째&quot;</strong>와 그<strong>&quot;두번째&quot;</strong></p>",
    );
  });

  it("renders italic and strikethrough spans at CJK punctuation boundaries", () => {
    expect(renderHtml("여기서 *기울임(체)*은 테스트")).toBe(
      "<p>여기서 <em>기울임(체)</em>은 테스트</p>",
    );
    expect(renderHtml('여기서 *"쌍따옴표"*는 테스트')).toBe(
      "<p>여기서 <em>&quot;쌍따옴표&quot;</em>는 테스트</p>",
    );
    expect(renderHtml('여기서 ~~"취소"~~를 테스트')).toBe(
      "<p>여기서 <del>&quot;취소&quot;</del>를 테스트</p>",
    );
    expect(renderHtml("여기서 ~~취소(선)~~을 테스트")).toBe(
      "<p>여기서 <del>취소(선)</del>을 테스트</p>",
    );
  });

  it("handles inline links, underline, headings, excerpts, and RSS feed consistently", () => {
    expect(renderHtml("**[링크](https://example.com)(설명)**라는")).toBe(
      '<p><strong><a href="https://example.com">링크</a>(설명)</strong>라는</p>',
    );
    expect(renderHtml("<u>**오미쿠지(おみくじ)**라는</u>")).toBe(
      "<p><u><strong>오미쿠지(おみくじ)</strong>라는</u></p>",
    );
    expect(createExcerpt("여기서 **오미쿠지(おみくじ)**라는 콘텐츠")).toBe(
      "여기서 오미쿠지(おみくじ)라는 콘텐츠",
    );
    expect(extractHeadings("## **오미쿠지(おみくじ)**라는 제목")).toEqual([
      expect.objectContaining({
        level: 2,
        text: "오미쿠지(おみくじ)라는 제목",
      }),
    ]);
    expect(
      renderFeedHtml(
        '여기서 **"쌍따옴표"**를 테스트',
        "https://blog.1000hyehyang.me/post",
      ),
    ).toBe('<p>여기서 <strong>"쌍따옴표"</strong>를 테스트</p>');
  });

  it("preserves code, math, spaces, lone tildes, and escaped markers untouched", () => {
    expect(renderHtml("코드 `**오미쿠지(おみくじ)**라는` 유지")).toBe(
      "<p>코드 <code>**오미쿠지(おみくじ)**라는</code> 유지</p>",
    );
    expect(renderHtml("수식 a*(b+c)*d 및 2 * 3 * 4 유지")).toBe(
      "<p>수식 a*(b+c)*d 및 2 * 3 * 4 유지</p>",
    );
    expect(renderHtml("귀여워~~!! (/≧▽≦)/")).toBe("<p>귀여워~~!! (/≧▽≦)/</p>");
    expect(renderHtml("공백 ** 볼드 ** 유지")).toBe(
      "<p>공백 ** 볼드 ** 유지</p>",
    );
    expect(renderHtml('이스케이프 \\**"쌍따옴표"**를 유지')).toBe(
      "<p>이스케이프 **&quot;쌍따옴표&quot;**를 유지</p>",
    );
  });
});
