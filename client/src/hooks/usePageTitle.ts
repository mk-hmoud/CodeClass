import { useEffect } from "react";

/** Names the browser tab, so that several open pages can be told apart. */
export const usePageTitle = (title?: string) =>
  useEffect(() => {
    document.title = title ? `${title} · CodeClass` : "CodeClass";
    return () => { document.title = "CodeClass"; };
  }, [title]);
