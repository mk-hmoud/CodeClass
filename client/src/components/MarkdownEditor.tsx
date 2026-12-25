import React, { useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { apiErrorMessage } from "@/lib/apiError";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import Markdown from "./Markdown";
import { Eye, Pencil, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/services/AssetService";

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  minHeight?: number;
  id?: string;
}

/**
 * A controlled description editor with Write / Preview tabs. Preview renders the
 * same <Markdown> students see. Images can be added by button, paste, or drag —
 * each uploads and inserts a Markdown image at the cursor.
 */
const MarkdownEditor: React.FC<Props> = ({
  value, onChange, placeholder, className, minHeight = 200, id,
}) => {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [uploading, setUploading] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) { onChange(value + snippet); return; }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + snippet + value.slice(end);
    onChange(next);
    // Restore caret just after the inserted text on the next tick.
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const uploadAndInsert = async (file: File) => {
    if (!file.type.startsWith("image/")) { toast.error("Only image files can be inserted."); return; }
    setUploading(true);
    try {
      const url = await uploadImage(file);
      const alt = file.name.replace(/\.[^.]+$/, "");
      insertAtCursor(`\n![${alt}](${url})\n`);
      toast.success("Image inserted");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to upload image"));
    } finally {
      setUploading(false);
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const img = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    const file = img?.getAsFile();
    if (file) { e.preventDefault(); uploadAndInsert(file); }
  };

  const onDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("image/"));
    if (file) { e.preventDefault(); uploadAndInsert(file); }
  };

  const TabButton = ({ t, icon: Icon, label }: { t: "write" | "preview"; icon: LucideIcon; label: string }) => (
    <button
      type="button"
      onClick={() => setTab(t)}
      className={cn(
        "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors",
        tab === t ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground"
      )}
    >
      <Icon size={13} /> {label}
    </button>
  );

  return (
    <div className={cn("rounded-md border border-border", className)}>
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-border bg-muted/30">
        <div className="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
          <TabButton t="write" icon={Pencil} label="Write" />
          <TabButton t="preview" icon={Eye} label="Preview" />
        </div>
        <div className="flex items-center gap-2">
          {tab === "write" && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-60"
            >
              {uploading ? <Loader2 size={13} className="animate-spin" /> : <ImagePlus size={13} />}
              {uploading ? "Uploading…" : "Image"}
            </button>
          )}
          <span className="text-[11px] text-muted-foreground pr-1">Markdown &amp; $math$</span>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAndInsert(f); e.target.value = ""; }}
      />

      {tab === "write" ? (
        <Textarea
          id={id}
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPaste}
          onDrop={onDrop}
          placeholder={placeholder}
          className="border-0 rounded-none focus-visible:ring-0 resize-y"
          style={{ minHeight }}
        />
      ) : (
        <div className="p-4 overflow-y-auto" style={{ minHeight }}>
          <Markdown>{value}</Markdown>
        </div>
      )}
    </div>
  );
};

export default MarkdownEditor;
