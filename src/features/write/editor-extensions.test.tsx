import { Editor } from "@tiptap/react";
import { readFile, readdir } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { parsePostFile } from "@/lib/content/post-file";
import { MarkdownContent } from "@/components/markdown";
import { markdownPlugins } from "@/lib/markdown-plugins";
import { editorExtensions, hasUnsupportedHtml } from "./editor-extensions";
import { nextCoverImageSrc } from "./cover-image";
import { readImageGroup } from "@/lib/image-group";
import { moveImage } from "./image-move";

vi.mock("server-only", () => ({}));

function rendered(source: string) {
  const div = document.createElement("div");
  div.innerHTML = renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={markdownPlugins}>{source}</ReactMarkdown>,
  );
  return div;
}
describe("single text format", () => {
  const formats = ["bold", "italic", "underline", "strike"] as const;
  function createEditor(content: string) {
    return new Editor({
      extensions: editorExtensions(),
      content,
      contentType: "markdown",
    });
  }

  it.each(formats)(
    "replaces %s on a selection and round-trips Korean text",
    (first) => {
      const editor = createEditor("강조입니다");
      for (const next of formats) {
        editor.commands.setTextSelection({ from: 1, to: 3 });
        editor.commands.setMark(first);
        editor.commands.toggleMark(next);
        const marks = first === next ? [] : [next];
        const expected = editor.getJSON();
        expect(
          editor.state.doc.nodeAt(1)?.marks.map((mark) => mark.type.name),
        ).toEqual(marks);
        const source = editor.getMarkdown();
        expect(hasUnsupportedHtml(source)).toBe(false);
        expect(rendered(source).textContent).toBe("강조입니다");
        editor.commands.setContent(source, { contentType: "markdown" });
        expect(editor.getJSON()).toEqual(expected);
      }
      editor.destroy();
    },
  );

  it("switches the typing format at the cursor and toggles it off", () => {
    const editor = createEditor("");
    editor.commands.toggleUnderline();
    editor.commands.toggleBold();
    expect(editor.isActive("underline")).toBe(false);
    expect(editor.isActive("bold")).toBe(true);
    editor.view.dispatch(editor.state.tr.insertText("첫째"));
    editor.commands.toggleItalic();
    editor.view.dispatch(editor.state.tr.insertText("둘째"));
    editor.commands.toggleItalic();
    editor.view.dispatch(editor.state.tr.insertText("끝"));
    expect(editor.getHTML()).toBe(
      "<p><strong>첫째</strong><em>둘째</em>끝</p>",
    );
    const expected = editor.getJSON();
    const source = editor.getMarkdown();
    expect(rendered(source).textContent).toBe("첫째둘째끝");
    editor.commands.setContent(source, { contentType: "markdown" });
    expect(editor.getJSON()).toEqual(expected);
    editor.destroy();
  });

  it("changes only the selected range, keeping links and undo history", () => {
    const editor = createEditor("[가나다라](https://example.com)");
    editor.commands.setTextSelection({ from: 2, to: 4 });
    editor.commands.toggleUnderline();
    const before = editor.getJSON();
    editor.commands.setTextSelection({ from: 3, to: 5 });
    editor.commands.toggleBold();
    const after = editor.getJSON();
    const source = editor.getMarkdown();
    const view = rendered(source);
    expect(view.querySelector("u")?.textContent).toBe("나");
    expect(view.querySelector("strong")?.textContent).toBe("다라");
    expect(view.querySelector("a")?.textContent).toBe("가나다라");
    expect(hasUnsupportedHtml(source)).toBe(false);
    editor.commands.undo();
    expect(editor.getJSON()).toEqual(before);
    editor.commands.redo();
    expect(editor.getJSON()).toEqual(after);
    editor.commands.setContent(source, { contentType: "markdown" });
    expect(editor.getJSON()).toEqual(after);
    editor.destroy();
  });

  it("keeps existing formatted text and limits new rich text pasted next to it", () => {
    const editor = createEditor("**<u>기존</u>** ");
    const existing = editor.state.doc.nodeAt(1);
    expect(existing?.marks).toHaveLength(2);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.view.pasteHTML(
      "<p><strong><em>추가</em></strong></p>",
      new Event("paste") as ClipboardEvent,
    );
    expect(editor.state.doc.nodeAt(1)).toEqual(existing);
    expect(editor.state.doc.lastChild?.lastChild?.textContent).toBe("추가");
    expect(editor.state.doc.lastChild?.lastChild?.marks).toHaveLength(1);
    editor.destroy();
  });
});

describe("Tiptap Markdown preservation", () => {
  it("accepts plain underline pairs before the editor opens and blocks other HTML", () => {
    expect(hasUnsupportedHtml("<u>**강조**</u> <u>밑줄</u>")).toBe(false);
    for (const source of [
      "<u>열림",
      "닫힘</u>",
      '<u class="custom">속성</u>',
      "<u>본문 <span>태그</span></u>",
      "<u>첫 문단\n\n다음 문단</u>",
    ]) {
      expect(hasUnsupportedHtml(source), source).toBe(true);
    }
    expect(
      rendered('<u class="custom">속성</u>').querySelector("u"),
    ).toBeNull();
  });
  it.each([
    [
      "![photo](https://example.com/photo.png)",
      "https://example.com/photo.png",
    ],
    ["![photo](<https://example.com/a).png>)", "https://example.com/a).png"],
    ["![photo](<https://example.com/a b.png>)", "https://example.com/a b.png"],
    [
      String.raw`![photo](<https://example.com/a\\b.png>)`,
      String.raw`https://example.com/a\b.png`,
    ],
    [
      String.raw`![photo](<https://example.com/a\<b\>.png>)`,
      "https://example.com/a<b>.png",
    ],
    [
      String.raw`![photo](<https://example.com/a\&copy;.png>)`,
      "https://example.com/a&copy;.png",
    ],
  ])("preserves image destinations after body edits: %s", (source, src) => {
    for (const settings of [
      {},
      { title: 'Image "title"', caption: "Keep caption", width: 65 },
      {
        layout: "collage",
        images: [
          { src, alt: "photo" },
          { src: "/second.png", alt: "second" },
        ],
        caption: "Keep group caption",
        linkHref: "https://example.com/target",
        linkTitle: "Keep link title",
      },
    ]) {
      const editor = new Editor({
        extensions: editorExtensions(),
        content: `${source}\n\nEdit here`,
        contentType: "markdown",
      });
      try {
        expect(editor.state.doc.firstChild?.attrs.src).toBe(src);
        editor.commands.setNodeSelection(0);
        editor.commands.updateAttributes("image", settings);
        editor.commands.insertContentAt(
          editor.state.doc.content.size - 1,
          " edited",
        );
        const expected = editor.state.doc.firstChild!.attrs;
        const expectedText = editor.state.doc.textContent;
        for (let attempt = 0; attempt < 2; attempt++) {
          const output = editor.getMarkdown();
          expect(hasUnsupportedHtml(output)).toBe(false);
          const view = rendered(output);
          expect(view.querySelectorAll("img")).toHaveLength(1);
          expect(view.querySelector("img")?.getAttribute("src")).toBe(
            rendered(source).querySelector("img")?.getAttribute("src"),
          );
          editor.commands.setContent(output, { contentType: "markdown" });
          const images: Record<string, unknown>[] = [];
          editor.state.doc.descendants((node) => {
            if (node.type.name === "image") images.push(node.attrs);
          });
          expect(images).toEqual([expected]);
          expect(editor.state.doc.textContent).toBe(expectedText);
        }
      } finally {
        editor.destroy();
      }
    }
  });

  it("keeps intrinsic image sizes through Markdown and HTML round trips", () => {
    const editor = new Editor({ extensions: editorExtensions() });
    const dimensions = { width: 800, height: 600 };
    editor.commands.insertContent({
      type: "image",
      attrs: { src: "https://example.com/photo.png", alt: "photo", dimensions },
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      editor.commands.setContent(editor.getMarkdown(), {
        contentType: "markdown",
      });
      expect(
        editor.getJSON().content?.find((node) => node.type === "image")?.attrs
          ?.dimensions,
      ).toEqual(dimensions);
      editor.commands.setContent(editor.getHTML());
      expect(
        editor.getJSON().content?.find((node) => node.type === "image")?.attrs
          ?.dimensions,
      ).toEqual(dimensions);
    }
    editor.destroy();
  });
  it("keeps literal list markers in paragraphs while preserving real lists and code", () => {
    const editor = new Editor({
      extensions: editorExtensions(),
      content:
        "<p>+ 추가 설명</p><p>+</p><p>앞<br>+ 다음 줄</p>" +
        "<blockquote><p>+ 인용</p></blockquote><ul><li><p>목록</p></li></ul>" +
        "<pre><code>+ 코드</code></pre><p>+1과 C++</p>",
    });
    const original = editor.getJSON();
    for (let attempt = 0; attempt < 2; attempt++) {
      const source = editor.getMarkdown();
      const view = rendered(source);
      expect(view.querySelectorAll("li")).toHaveLength(1);
      expect(view.querySelector("li")?.textContent).toBe("목록");
      expect(view.querySelector("blockquote")?.textContent).toContain("+ 인용");
      expect(view.querySelector("code")?.textContent.trim()).toBe("+ 코드");
      expect(view.querySelector("p")?.textContent).toBe("+ 추가 설명");
      expect(source).toContain("+1과 C++");
      editor.commands.setContent(source, { contentType: "markdown" });
      expect(editor.getJSON()).toEqual(original);
    }
    editor.destroy();
  });
  it("preserves every empty paragraph through publishing and repeated reopening", () => {
    const editor = new Editor({
      extensions: editorExtensions(),
      content:
        "<p></p><p>앞  문단</p><p></p><p></p><p>뒤<br>문단</p>" +
        "<blockquote><p>인용</p><p></p><p>다음 인용</p></blockquote>" +
        "<ul><li><p>목록</p><p></p><p>목록의 다음 문단</p></li></ul><p></p>",
    });
    const original = editor.getJSON();
    for (let attempt = 0; attempt < 3; attempt++) {
      const source = editor.getMarkdown();
      expect(hasUnsupportedHtml(source)).toBe(false);
      const div = document.createElement("div");
      div.innerHTML = renderToStaticMarkup(<MarkdownContent source={source} />);
      expect(div.querySelectorAll("p")).toHaveLength(12);
      expect(div.querySelector("blockquote")?.textContent).toContain(
        "다음 인용",
      );
      expect(div.querySelectorAll("br")).toHaveLength(1);
      editor.commands.setContent(source, { contentType: "markdown" });
      expect(editor.getJSON()).toEqual(original);
    }
    editor.destroy();
  });

  it("renders nested and loose task lists with the editor's checkbox layout", () => {
    const div = document.createElement("div");
    div.innerHTML = renderToStaticMarkup(
      <MarkdownContent source={"- [x] 완료\n  - [ ] 내부\n\n- [ ] 대기"} />,
    );
    expect(div.querySelectorAll('li[data-type="taskItem"]')).toHaveLength(3);
    expect(div.querySelectorAll("li > label > input[disabled]")).toHaveLength(
      3,
    );
    expect(div.querySelectorAll("input[checked]")).toHaveLength(1);
    expect(div.querySelector("li > div > p")?.textContent).toBe("완료");
  });

  it("moves photos both ways, keeps metadata and cover, and restores their order with undo and reopening", () => {
    let cover = "https://example.com/one.png";
    const editor = new Editor({
      extensions: editorExtensions(),
      content:
        "![one](https://example.com/one.png)\n\nBetween\n\n![two](https://example.com/two.png)",
      contentType: "markdown",
      onUpdate: ({ transaction }) => {
        cover = nextCoverImageSrc(transaction, cover);
      },
    });
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("image", {
      caption: "Keep this caption",
      width: 65,
      align: "right",
    });
    const original = editor.getMarkdown();
    const first = editor.state.doc.firstChild!;
    let last = 0;
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name === "image") last = offset;
    });
    const lastPhoto = () => {
      let photo = editor.state.doc.firstChild!;
      editor.state.doc.forEach((node) => {
        if (node.type.name === "image") photo = node;
      });
      return photo;
    };
    expect(moveImage(editor, last, 0)).toBe(true);
    expect(editor.state.doc.firstChild?.attrs.src).toBe(
      "https://example.com/two.png",
    );
    expect(cover).toBe("https://example.com/one.png");
    expect(moveImage(editor, 0, editor.state.doc.content.size)).toBe(true);
    expect(editor.getMarkdown()).toBe(original);
    expect(moveImage(editor, 0, editor.state.doc.content.size)).toBe(true);
    expect(lastPhoto().attrs).toEqual(first.attrs);
    const moved = editor.getMarkdown();
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getMarkdown()).toBe(original);
    expect(editor.commands.redo()).toBe(true);
    expect(editor.getMarkdown()).toBe(moved);
    editor.commands.setContent(moved, { contentType: "markdown" });
    expect(lastPhoto().attrs).toEqual(first.attrs);
    expect(cover).toBe("https://example.com/one.png");
    expect(moveImage(editor, 0, 1)).toBe(false);
    expect(moveImage(editor, -1, 0)).toBe(false);
    expect(moveImage(editor, 0, editor.state.doc.content.size + 1)).toBe(false);
    editor.setEditable(false);
    expect(moveImage(editor, editor.state.doc.content.size - 1, 0)).toBe(false);
    editor.destroy();
  });
  it("preserves linked images and link titles through body edits and HTML paste", () => {
    const source =
      '[![photo](https://example.com/photo.png "image title")](https://example.com/target "link title")\n\nEdit here';
    const editor = new Editor({
      extensions: editorExtensions(),
      content: source,
      contentType: "markdown",
    });
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: "paragraph",
      content: [{ type: "text", text: "Added" }],
    });
    const output = editor.getMarkdown();
    const link = rendered(output).querySelector("a:has(img)");
    expect(link).toHaveAttribute("href", "https://example.com/target");
    expect(link).toHaveAttribute("title", "link title");
    expect(link?.querySelector("img")).toHaveAttribute("title", "image title");
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(
      rendered(editor.getMarkdown()).querySelector("a:has(img)"),
    ).toHaveAttribute("href", "https://example.com/target");
    editor.commands.setContent(output, { contentType: "markdown" });
    expect(
      rendered(editor.getMarkdown()).querySelector("a:has(img)"),
    ).toHaveAttribute("title", "link title");
    editor.destroy();
  });

  it("edits footnotes without losing references, paragraphs, lists or code", () => {
    const source =
      "Text[^note] and again[^note].\n\n[^note]: **Important** [source](https://example.com)\n\n    Second paragraph.\n\n    - first\n    - second\n\n    ```ts\n    const value = 1;\n    ```\n\nAfter";
    const editor = new Editor({
      extensions: editorExtensions(),
      content: source,
      contentType: "markdown",
    });
    expect(
      editor
        .getJSON()
        .content?.filter((node) => node.type === "footnoteDefinition"),
    ).toHaveLength(1);
    let position = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === "Second paragraph.") position = pos;
    });
    expect(position).toBeGreaterThan(0);
    editor.commands.insertContentAt(position, "Edited ");
    const output = editor.getMarkdown();
    expect(output).toContain("[^note]:");
    const view = rendered(output);
    expect(view.querySelectorAll("[data-footnote-ref]")).toHaveLength(2);
    expect(view.querySelector("[data-footnotes]")).toHaveTextContent(
      "Edited Second paragraph.",
    );
    expect(view.querySelector("[data-footnotes] ul")?.children).toHaveLength(2);
    expect(view.querySelector("[data-footnotes] pre code")).toHaveTextContent(
      "const value = 1;",
    );
    expect(
      view.querySelector('[data-footnotes] a[href="https://example.com"]'),
    ).toBeTruthy();
    const before = editor.getJSON();
    editor.commands.setContent(output, { contentType: "markdown" });
    expect(editor.getJSON()).toEqual(before);
    editor.destroy();
  });

  it("keeps escaped footnote-like text and code literal", () => {
    const source = "\\[^literal] and `[^code]`\n\n```md\n[^code]: example\n```";
    const editor = new Editor({
      extensions: editorExtensions(),
      content: source,
      contentType: "markdown",
    });
    expect(rendered(editor.getMarkdown()).textContent).toBe(
      rendered(source).textContent,
    );
    expect(
      editor
        .getJSON()
        .content?.some((node) => node.type === "footnoteDefinition"),
    ).toBe(false);
    editor.destroy();
  });
  it("saves underlines and renders them in posts", () => {
    const editor = new Editor({
      extensions: editorExtensions(),
      content: "밑줄",
      contentType: "markdown",
    });
    editor.commands.setTextSelection({ from: 1, to: 3 });
    editor.commands.toggleUnderline();
    const source = editor.getMarkdown();
    expect(source).toContain("<u>밑줄</u>");
    expect(hasUnsupportedHtml(source)).toBe(false);
    expect(renderToStaticMarkup(<MarkdownContent source={source} />)).toContain(
      "<u>밑줄</u>",
    );
    editor.commands.setContent(source, { contentType: "markdown" });
    expect(editor.getHTML()).toContain("<u>밑줄</u>");
    expect(
      renderToStaticMarkup(<MarkdownContent source="<u>**강조**</u>" />),
    ).toContain("<u><strong>강조</strong></u>");
    const literal = renderToStaticMarkup(
      <MarkdownContent source="++그대로++" />,
    );
    expect(literal).not.toContain("<u>");
    expect(literal).toContain("++그대로++");
    expect(
      renderToStaticMarkup(
        <MarkdownContent source={"문장<u>밑줄</u> \\+\\+그대로\\+\\+"} />,
      ),
    ).toContain("문장<u>밑줄</u> ++그대로++");
    expect(
      renderToStaticMarkup(<MarkdownContent source="C++ and C++" />),
    ).toContain("C++ and C++");
    expect(rendered("`<u>code</u>`").querySelector("code")?.textContent).toBe(
      "<u>code</u>",
    );
    editor.destroy();
  });
  it("highlights editable code without changing saved Markdown", async () => {
    const source = "```ts\nconst value = 1;\nconst next = 2;\n```";
    const editor = new Editor({
      extensions: editorExtensions(),
      content: source,
      contentType: "markdown",
    });

    await waitFor(() =>
      expect(
        editor.view.dom.querySelectorAll(".writer-code-token").length,
      ).toBeGreaterThan(0),
    );
    expect(
      editor.view.dom
        .querySelector(".writer-code-token")
        ?.getAttribute("style"),
    ).toContain("--shiki-dark:");
    expect(editor.view.dom.querySelector("pre code")?.textContent).toBe(
      "const value = 1;\nconst next = 2;",
    );
    expect(editor.getMarkdown()).toContain(source);

    editor.commands.setTextSelection(5);
    editor.commands.insertContent("x");
    await waitFor(() =>
      expect(editor.view.dom.querySelector("pre code")?.textContent).toContain(
        "x",
      ),
    );
    expect(editor.getMarkdown()).toContain("```ts");
    editor.commands.updateAttributes("codeBlock", {
      language: "not-a-real-language",
    });
    await waitFor(() =>
      expect(
        editor.view.dom.querySelectorAll(".writer-code-token"),
      ).toHaveLength(0),
    );
    editor.destroy();
  });
  it("edits table dimensions without losing cells or Markdown", () => {
    const editor = new Editor({
      extensions: editorExtensions(),
      content: "앞 문단\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n뒤 문단",
      contentType: "markdown",
    });
    const firstParagraph = editor.state.doc.firstChild!;
    editor.commands.setTextSelection(firstParagraph.nodeSize + 4);
    expect(editor.state.doc.child(1).childCount).toBe(2);
    expect(editor.commands.addRowAfter()).toBe(true);
    expect(editor.commands.addColumnAfter()).toBe(true);
    expect(editor.state.doc.child(1).childCount).toBe(3);
    expect(editor.state.doc.child(1).firstChild?.childCount).toBe(3);
    const tablePosition = firstParagraph.nodeSize;
    const expanded = editor.state.doc.child(1);
    const addedRowPosition = tablePosition + 1 + expanded.child(0).nodeSize;
    editor.commands.setTextSelection(addedRowPosition + 3);
    expect(editor.commands.deleteRow()).toBe(true);
    const firstRow = editor.state.doc.child(1).firstChild!;
    editor.commands.setTextSelection(
      tablePosition + 4 + firstRow.child(0).nodeSize,
    );
    expect(editor.commands.deleteColumn()).toBe(true);
    expect(editor.state.doc.child(1).childCount).toBe(2);
    expect(editor.state.doc.child(1).firstChild?.childCount).toBe(2);
    expect(editor.state.doc.firstChild?.textContent).toBe("앞 문단");
    const saved = editor.getMarkdown();
    expect(saved).toContain("| 1");
    expect(saved).toContain("2");
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getMarkdown()).not.toBe(saved);
    expect(editor.commands.redo()).toBe(true);
    expect(editor.getMarkdown()).toBe(saved);
    editor.commands.setContent(saved, { contentType: "markdown" });
    expect(editor.state.doc.child(1).type.name).toBe("table");
    expect(editor.state.doc.child(1).childCount).toBe(2);
    expect(editor.state.doc.child(1).firstChild?.childCount).toBe(2);
    editor.destroy();
  });
  it("keeps image alignment, size and caption after saving and reopening", () => {
    const editor = new Editor({
      extensions: editorExtensions(),
      content: '![설명](https://example.com/image.png "기존 제목")',
      contentType: "markdown",
    });
    const original = editor.getMarkdown();
    expect(original).toContain('"기존 제목"');
    const image = editor.state.doc.firstChild!;
    expect(image.type.name).toBe("image");
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("image", {
      align: "right",
      width: 65,
      caption: '캡션 "한글"',
    });
    const saved = editor.getMarkdown();
    expect(saved).toContain("blog-image:v1:");
    editor.commands.setContent(saved, { contentType: "markdown" });
    expect(editor.state.doc.firstChild?.attrs).toMatchObject({
      align: "right",
      width: 65,
      caption: '캡션 "한글"',
      title: "기존 제목",
    });
    const publicView = document.createElement("div");
    publicView.innerHTML = renderToStaticMarkup(
      <MarkdownContent source={saved} />,
    );
    expect(publicView.querySelector(".markdown-image-frame")).toHaveAttribute(
      "data-align",
      "right",
    );
    expect(publicView.querySelector(".markdown-image-frame")).toHaveStyle({
      "--image-width": "65%",
    });
    expect(
      publicView.querySelector(".markdown-image-caption"),
    ).toHaveTextContent('캡션 "한글"');
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("image", {
      align: "center",
      width: 100,
      caption: "",
    });
    expect(editor.getMarkdown().trim()).toBe(`${original.trim()}\n\n&nbsp;`);
    editor.destroy();
  });
  it("keeps the cover URL in sync when its image URL changes or is removed", () => {
    let cover = "https://example.com/old.png";
    const editor = new Editor({
      extensions: editorExtensions(),
      content: "![사진](https://example.com/old.png)",
      contentType: "markdown",
      onUpdate: ({ transaction }) => {
        cover = nextCoverImageSrc(transaction, cover);
      },
    });
    editor.commands.setNodeSelection(0);
    editor.commands.updateAttributes("image", {
      src: "https://example.com/new.png",
    });
    expect(cover).toBe("https://example.com/new.png");
    editor.commands.deleteSelection();
    expect(cover).toBe("");
    editor.destroy();
  });
  it("does not move the cover to a different image when its image is deleted", () => {
    let cover = "https://example.com/cover.png";
    const editor = new Editor({
      extensions: editorExtensions(),
      content:
        "![대표](https://example.com/cover.png)\n\n![다음](https://example.com/next.png)",
      contentType: "markdown",
      onUpdate: ({ transaction }) => {
        cover = nextCoverImageSrc(transaction, cover);
      },
    });
    editor.commands.setNodeSelection(0);
    editor.commands.deleteSelection();
    expect(cover).toBe("");
    editor.destroy();
  });
  it("keeps the cover while another copy of the same image remains", () => {
    const src = "https://example.com/cover.png";
    let cover = src;
    const editor = new Editor({
      extensions: editorExtensions(),
      content: `![첫 번째](${src})\n\n![두 번째](${src})`,
      contentType: "markdown",
      onUpdate: ({ transaction }) => {
        cover = nextCoverImageSrc(transaction, cover);
      },
    });
    const removeFirstImage = () => {
      let position = -1;
      let size = 0;
      editor.state.doc.descendants((node, offset) => {
        if (node.type.name === "image" && position === -1) {
          position = offset;
          size = node.nodeSize;
        }
      });
      editor.commands.deleteRange({ from: position, to: position + size });
    };
    removeFirstImage();
    expect(cover).toBe(src);
    removeFirstImage();
    expect(cover).toBe("");
    editor.destroy();
  });
  it("keeps the batch identity of separate photos through Markdown reopening", () => {
    const batchId = "12345678-1234-1234-1234-123456789abc";
    const editor = new Editor({ extensions: editorExtensions() });
    editor.commands.insertContentAt(0, [
      {
        type: "image",
        attrs: { src: "https://example.com/one.png", alt: "하나", batchId },
      },
      {
        type: "image",
        attrs: { src: "https://example.com/two.png", alt: "둘", batchId },
      },
    ]);
    const saved = editor.getMarkdown();
    expect(saved.match(/blog-image:v1:/g)).toHaveLength(2);
    editor.commands.setContent(saved, { contentType: "markdown" });
    const images: string[] = [];
    editor.state.doc.descendants((node) => {
      if (node.type.name === "image") images.push(node.attrs.batchId);
    });
    expect(images).toEqual([batchId, batchId]);
    editor.destroy();
  });
  it("saves image groups, restores their layout and updates the cover on removal", () => {
    let cover = "https://example.com/second.png";
    const images = [
      { src: "https://example.com/first.png", alt: "첫 [사진]" },
      { src: cover, alt: "둘째 사진" },
    ];
    const editor = new Editor({
      extensions: editorExtensions(),
      content: "시작",
      contentType: "markdown",
      onUpdate: ({ transaction }) => {
        cover = nextCoverImageSrc(transaction, cover);
      },
    });
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: "image",
      attrs: {
        ...images[0],
        layout: "collage",
        images,
        caption: "함께 찍은 사진",
      },
    });
    expect(editor.commands.undo()).toBe(true);
    expect(editor.getMarkdown()).not.toContain("blog-image-group:v1:");
    expect(editor.commands.redo()).toBe(true);
    cover = images[1].src;
    const saved = editor.getMarkdown();
    expect(saved).toContain("blog-image-group:v1:");
    expect(
      readImageGroup(saved.match(/"(blog-image-group:[^"]+)"/)?.[1]),
    ).toMatchObject({
      layout: "collage",
      images,
      caption: "함께 찍은 사진",
    });
    editor.commands.setContent(saved, { contentType: "markdown" });
    expect(editor.state.doc.child(1).attrs).toMatchObject({
      layout: "collage",
      images,
      caption: "함께 찍은 사진",
    });
    expect(editor.state.doc.child(1).attrs.alt).toBe("첫 [사진]");
    const publicView = document.createElement("div");
    publicView.innerHTML = renderToStaticMarkup(
      <MarkdownContent source={saved} />,
    );
    expect(
      publicView.querySelectorAll(".markdown-image-group img"),
    ).toHaveLength(2);
    expect(publicView.querySelector(".markdown-image-group")).toHaveAttribute(
      "data-layout",
      "collage",
    );
    expect(publicView.querySelector(".markdown-image-group")).toHaveTextContent(
      "함께 찍은 사진",
    );
    const groupPosition = editor.state.doc.firstChild!.nodeSize;
    editor.commands.setNodeSelection(groupPosition);
    editor.commands.updateAttributes("image", {
      images: [
        images[0],
        { src: "https://example.com/third.png", alt: "셋째" },
      ],
      layout: "slide",
    });
    expect(cover).toBe("https://example.com/third.png");
    const slideView = document.createElement("div");
    slideView.innerHTML = renderToStaticMarkup(
      <MarkdownContent source={editor.getMarkdown()} />,
    );
    expect(slideView.querySelector('[aria-label="다음 사진"]')).not.toBeNull();
    editor.commands.deleteSelection();
    expect(cover).toBe("");
    editor.destroy();
  });
  it("round-trips formatting, images, lists, tables and code", () => {
    const source =
      "# 제목\n\n**굵게** *기울임* ~~취소~~ [링크](https://example.com)\n\n![설명](https://example.com/image.png)\n\n- [x] 완료\n- [ ] 대기\n\n> 인용\n\n```ts\nconst a = '<text>';\n```\n\n| A | B |\n| - | - |\n| C | D |";
    const editor = new Editor({
      extensions: editorExtensions(),
      content: source,
      contentType: "markdown",
    });
    const output = editor.getMarkdown();
    expect(output).toContain("https://example.com/image.png");
    expect(output).toContain("- [x] 완료");
    expect(output).toContain("```ts");
    expect(rendered(output).querySelectorAll("table")).toHaveLength(1);
    editor.commands.setContent(output, { contentType: "markdown" });
    expect(rendered(editor.getMarkdown()).textContent?.trim()).toBe(
      rendered(output).textContent?.trim(),
    );
    editor.destroy();
  });
  it("preserves migrated articles' visible text, code and links through visual editing", async () => {
    for (const name of await readdir("tests/fixtures/posts")) {
      if (!name.endsWith(".md")) continue;
      const { body } = parsePostFile(
        await readFile(`tests/fixtures/posts/${name}`, "utf8"),
        name.slice(0, -3),
      );
      expect(hasUnsupportedHtml(body), name).toBe(false);
      const editor = new Editor({
        extensions: editorExtensions(),
        content: body,
        contentType: "markdown",
      });
      const before = rendered(body);
      const after = rendered(editor.getMarkdown());
      const a = after.textContent!.replace(/\s/g, "");
      const b = before.textContent!.replace(/\s/g, "");
      const mismatch = [...a].findIndex((_, i) => a[i] !== b[i]);
      expect(
        a.slice(Math.max(0, mismatch - 50), mismatch + 120),
        `${name}: offset ${mismatch}; lengths ${a.length}/${b.length}`,
      ).toBe(b.slice(Math.max(0, mismatch - 50), mismatch + 120));
      expect(a.length, name).toBe(b.length);
      for (const selector of ["pre code", "img", "a", "u"]) {
        const values = (div: HTMLElement) =>
          Array.from(div.querySelectorAll(selector)).map((el) =>
            selector === "img"
              ? el.getAttribute("src")
              : selector === "a"
                ? el.getAttribute("href")
                : el.textContent,
          );
        expect(values(after), `${name}: ${selector}`).toEqual(values(before));
      }
      editor.destroy();
    }
  });
  it("detects unsupported raw HTML without blocking code examples", () => {
    expect(
      hasUnsupportedHtml("<iframe src='https://example.com'></iframe>"),
    ).toBe(true);
    expect(
      hasUnsupportedHtml("```java\nList<String> list;\n```\n\n`<tag>`"),
    ).toBe(false);
  });
});
