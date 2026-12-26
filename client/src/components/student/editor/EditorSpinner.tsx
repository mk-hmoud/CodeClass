import { cn } from "@/lib/utils";

const EditorSpinner = ({ className }: { className: string }) => (
  <div className={cn("flex flex-col items-center justify-center gap-3 bg-background text-muted-foreground", className)}>
    <div className="w-10 h-10 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
    <p className="text-sm">Loading assignment…</p>
  </div>
);

export default EditorSpinner;
