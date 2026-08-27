import { type Editor, useEditorState } from "@tiptap/react";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
} from "lucide-react";

type Props = { editor: Editor };

// TipTap v3 does not re-render on every transaction, so reading
// `editor.isActive(...)` during render yields whatever was true when the
// component last rendered — the buttons would look inert while typing.
// `useEditorState` subscribes to just these flags and re-renders on change.
export function ArticleEditorToolbar({ editor }: Props) {
  const state = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      heading2: instance.isActive("heading", { level: 2 }),
      heading3: instance.isActive("heading", { level: 3 }),
      bold: instance.isActive("bold"),
      italic: instance.isActive("italic"),
      strike: instance.isActive("strike"),
      code: instance.isActive("code"),
      bulletList: instance.isActive("bulletList"),
      orderedList: instance.isActive("orderedList"),
      blockquote: instance.isActive("blockquote"),
      canUndo: instance.can().undo(),
      canRedo: instance.can().redo(),
    }),
  });

  const groups = [
    [
      {
        label: "Heading 2",
        icon: Heading2,
        active: state.heading2,
        run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      },
      {
        label: "Heading 3",
        icon: Heading3,
        active: state.heading3,
        run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      },
    ],
    [
      {
        label: "Bold",
        icon: Bold,
        active: state.bold,
        run: () => editor.chain().focus().toggleBold().run(),
      },
      {
        label: "Italic",
        icon: Italic,
        active: state.italic,
        run: () => editor.chain().focus().toggleItalic().run(),
      },
      {
        label: "Strikethrough",
        icon: Strikethrough,
        active: state.strike,
        run: () => editor.chain().focus().toggleStrike().run(),
      },
      {
        label: "Inline code",
        icon: Code,
        active: state.code,
        run: () => editor.chain().focus().toggleCode().run(),
      },
    ],
    [
      {
        label: "Bullet list",
        icon: List,
        active: state.bulletList,
        run: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        label: "Numbered list",
        icon: ListOrdered,
        active: state.orderedList,
        run: () => editor.chain().focus().toggleOrderedList().run(),
      },
      {
        label: "Quote",
        icon: Quote,
        active: state.blockquote,
        run: () => editor.chain().focus().toggleBlockquote().run(),
      },
      {
        label: "Divider",
        icon: Minus,
        active: false,
        run: () => editor.chain().focus().setHorizontalRule().run(),
      },
    ],
    [
      {
        label: "Undo",
        icon: Undo2,
        active: false,
        disabled: !state.canUndo,
        run: () => editor.chain().focus().undo().run(),
      },
      {
        label: "Redo",
        icon: Redo2,
        active: false,
        disabled: !state.canRedo,
        run: () => editor.chain().focus().redo().run(),
      },
    ],
  ];

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-base-300 bg-base-100 px-2 py-1.5">
      {groups.map((group, groupIndex) => (
        <div key={group[0].label} className="flex items-center gap-1">
          {groupIndex > 0 && <div className="mx-1 h-5 w-px bg-base-300" />}
          {group.map((action) => (
            <button
              key={action.label}
              type="button"
              aria-label={action.label}
              aria-pressed={action.active}
              title={action.label}
              disabled={"disabled" in action ? action.disabled : false}
              className={`btn btn-ghost btn-xs ${action.active ? "btn-active" : ""}`}
              onClick={action.run}
            >
              <action.icon className="size-4" />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
