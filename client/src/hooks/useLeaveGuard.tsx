import { useEffect, useRef } from "react";
import { useBlocker, useNavigate } from "react-router-dom";
import ConfirmDialog from "@/components/ui/confirm-dialog";

/**
 * Asks before the page is left while `unsaved`. Show the `dialog` in the page,
 * and go away with `leave` once the work is saved: that does not ask.
 */
export const useLeaveGuard = (unsaved: boolean) => {
  const navigate = useNavigate();
  const saved = useRef(false);
  // Someone who was signed out has to leave, whatever is on the page.
  const mustAsk = () => unsaved && !saved.current && !!localStorage.getItem("token");
  const mustAskRef = useRef(mustAsk);
  mustAskRef.current = mustAsk;

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search && mustAskRef.current());

  // Closing or reloading the tab: the browser asks in its own words.
  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => { if (mustAskRef.current()) event.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);

  /** Say that the work is saved, for someone else to leave the page after it. */
  const release = () => { saved.current = true; };
  const leave = (path: string) => {
    release();
    navigate(path);
  };

  const dialog = (
    <ConfirmDialog
      open={blocker.state === "blocked"}
      title="Leave without saving?"
      description="What you entered on this page is not saved and will be lost."
      confirmLabel="Leave page"
      cancelLabel="Stay here"
      onCancel={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
    />
  );
  return { dialog, leave, release };
};
