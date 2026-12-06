import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";

/**
 * Problem descriptions are authored in Markdown (the AI drafter and the import
 * format both produce it). We render GFM + KaTeX math, styled with the app's
 * typography (`prose`) classes.
 *
 * Security: react-markdown escapes raw HTML by default and we deliberately do
 * NOT add rehype-raw — descriptions also arrive via AI/import, so no author can
 * inject markup. Links open in a new tab; images are size-constrained and their
 * `/api/...` srcs are resolved against the API origin (see apiOrigin below) so
 * uploaded images load in dev (:5173) and prod alike.
 */

// VITE_API_URL is ".../api"; strip the trailing /api to get the origin that
// serves uploaded assets. Empty string => same-origin (prod, behind the nginx
// /api/ proxy), which is the correct default.
const apiOrigin = (import.meta.env.VITE_API_URL || "")
  .replace(/\/api\/?$/, "")
  .replace(/\/$/, "");

const resolveSrc = (src?: string): string | undefined => {
  if (!src) return src;
  if (src.startsWith("/api/")) return `${apiOrigin}${src}`;
  return src;
};

interface Props {
  children: string | null | undefined;
  className?: string;
}

const Markdown: React.FC<Props> = ({ children, className }) => {
  if (!children || !children.trim()) {
    return <p className="text-muted-foreground italic text-sm">No description provided.</p>;
  }
  return (
    <div className={cn("prose prose-sm dark:prose-invert max-w-none break-words", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a: ({ node, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer" />
          ),
          img: ({ node, src, alt, ...props }) => (
            <img
              {...props}
              src={resolveSrc(typeof src === "string" ? src : undefined)}
              alt={alt ?? ""}
              loading="lazy"
              className="rounded-md border border-border max-w-full h-auto"
            />
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
};

export default Markdown;
