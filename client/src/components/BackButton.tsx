import React from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/** The small "Back to …" at the top of a page. */
const BackButton: React.FC<{ onClick: () => void; className?: string; children: React.ReactNode }> = ({ onClick, className, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn("flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors", className)}
  >
    <ArrowLeft size={15} />
    {children}
  </button>
);

export default BackButton;
