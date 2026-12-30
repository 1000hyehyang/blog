"use client";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Table2,
  Undo2,
  Redo2,
  ImagePlus,
  type LucideIcon,
} from "lucide-react";

import { MAX_LANGUAGE_LABEL_LENGTH } from "@/lib/markdown-code";
import { IconButton } from "./icon-button";
import styles from "./writer.module.css";

type ToolbarAction = {
  label: string;
  Icon: LucideIcon;
  pressed?: boolean;
  command: () => void;
};

export function EditorToolbar({
  editor,
  busy,
  unsupported,
  onChooseImage,
}: {
  editor: Editor | null;
  busy: boolean;
  unsupported: boolean;
  onChooseImage: () => void;
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor }) => {
      return {
        bold: editor?.isActive("bold"),
        italic: editor?.isActive("italic"),
        underline: editor?.isActive("underline"),
        strike: editor?.isActive("strike"),
        bulletList: editor?.isActive("bulletList"),
        orderedList: editor?.isActive("orderedList"),
        taskList: editor?.isActive("taskList"),
        blockquote: editor?.isActive("blockquote"),
        codeBlock: editor?.isActive("codeBlock"),
        codeLanguage: editor?.getAttributes("codeBlock").language as
          string | undefined,
      };
    },
  });
  const formattingDisabled = !editor || unsupported;
  const actions: ToolbarAction[] = [
    {
      label: "굵게",
      Icon: Bold,
      pressed: active?.bold,
      command: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: "기울임",
      Icon: Italic,
      pressed: active?.italic,
      command: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: "밑줄",
      Icon: Underline,
      pressed: active?.underline,
      command: () => editor?.chain().focus().toggleUnderline().run(),
    },
    {
      label: "취소선",
      Icon: Strikethrough,
      pressed: active?.strike,
      command: () => editor?.chain().focus().toggleStrike().run(),
    },
    {
      label: "인용",
      Icon: Quote,
      pressed: active?.blockquote,
      command: () => editor?.chain().focus().toggleBlockquote().run(),
    },
    {
      label: "목록",
      Icon: List,
      pressed: active?.bulletList,
      command: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      label: "번호 목록",
      Icon: ListOrdered,
      pressed: active?.orderedList,
      command: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      label: "체크리스트",
      Icon: ListTodo,
      pressed: active?.taskList,
      command: () => editor?.chain().focus().toggleTaskList().run(),
    },
    {
      label: "표",
      Icon: Table2,
      command: () =>
        editor
          ?.chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: false })
          .run(),
    },
    {
      label: "실행 취소",
      Icon: Undo2,
      command: () => editor?.chain().focus().undo().run(),
    },
    {
      label: "다시 실행",
      Icon: Redo2,
      command: () => editor?.chain().focus().redo().run(),
    },
  ];

  return (
    <fieldset className={styles.toolbar} disabled={busy} aria-label="본문 서식">
      <IconButton
        label="이미지"
        disabled={formattingDisabled}
        onClick={onChooseImage}
      >
        <ImagePlus size={20} />
      </IconButton>
      <span className={styles.fontLabel}>기본 서체</span>
      <span className={styles.separator} />
      {actions.map(({ label, Icon, pressed, command }) => (
        <IconButton
          key={label}
          label={label}
          aria-pressed={Boolean(pressed)}
          disabled={formattingDisabled}
          onClick={command}
        >
          <Icon size={19} strokeWidth={1.7} />
        </IconButton>
      ))}
      {active?.codeBlock && (
        <input
          className={styles.codeLanguage}
          aria-label="코드 언어"
          placeholder="언어 (ts, js, python…)"
          value={active.codeLanguage ?? ""}
          maxLength={MAX_LANGUAGE_LABEL_LENGTH}
          disabled={formattingDisabled}
          onChange={(event) =>
            editor?.commands.updateAttributes("codeBlock", {
              language: event.target.value.toLowerCase().replace(/\s/g, ""),
            })
          }
        />
      )}
    </fieldset>
  );
}
