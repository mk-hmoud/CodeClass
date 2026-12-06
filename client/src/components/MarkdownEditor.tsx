import React, { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import Markdown from "./Markdown";
import { Eye, Pencil } from "lucide-react";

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
 * same <Markdown> students see. Phase 2 adds image paste/drop here.
 */
const MarkdownEditor: React.FC<Props> = ({
  value, onChange, placeholder, className, minHeight = 200, id,
}) => {
  const [tab, setTab] = useState<"write" | "preview">("write");

  const TabButton = ({ t, icon: Icon, label }: { t: "write" | "preview"; icon: any; label: string }) => (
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
        <span className="text-[11px] text-muted-foreground pr-1">Markdown &amp; $math$ supported</span>
      </div>

      {tab === "write" ? (
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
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
