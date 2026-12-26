import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SESSION_ENDING_EVENT } from "@/services/APIclient";

const AUTO_SAVE_INTERVAL = 30000;

export type SaveStatus = "saved" | "unsaved" | "saving";

/**
 * Keeps the student's work saved in this browser: every half minute, and when
 * they switch problem, leave the page, close the tab or are signed out.
 * `store` writes the work as it is now and tells whether that worked.
 */
export const useDraft = (store: () => boolean) => {
  const [status, setStatus] = useState<SaveStatus>("saved");

  const save = (silent = false) => {
    setStatus("saving");
    const success = store();
    setStatus(success ? "saved" : "unsaved");
    if (silent) return;
    if (success) toast.success("Code saved");
    else toast.error("Failed to save code");
  };

  // The timer and the listeners below call the latest save (current language and code).
  const saveRef = useRef(save);
  saveRef.current = save;
  // Not after a logout: that cleared the drafts for the next person here.
  const flushRef = useRef(() => {});
  flushRef.current = () => {
    if (status === "unsaved" && localStorage.getItem("token")) save(true);
  };

  useEffect(() => {
    if (status !== "unsaved") return;
    const interval = setInterval(() => saveRef.current(true), AUTO_SAVE_INTERVAL);
    return () => clearInterval(interval);
  }, [status]);

  // A layout effect, because its cleanup runs while the editor still holds its text.
  useLayoutEffect(() => {
    const flush = () => flushRef.current();
    window.addEventListener("pagehide", flush);
    window.addEventListener(SESSION_ENDING_EVENT, flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener(SESSION_ENDING_EVENT, flush);
      flush();
    };
  }, []);

  return { status, setStatus, save };
};
