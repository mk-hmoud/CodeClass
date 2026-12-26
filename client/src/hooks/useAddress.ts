import { useSearchParams } from "react-router-dom";

/** Reads and changes the ?name=value parts of the address, so that reloading,
 *  sharing and the Back button keep the reader where they were. */
export const useAddress = () => {
  const [params, setParams] = useSearchParams();
  return {
    get: (name: string) => params.get(name),
    /** null takes a part out. `step` makes the Back button return to what was shown before. */
    set: (changes: Record<string, string | null>, step = false) =>
      setParams((old) => {
        const next = new URLSearchParams(old);
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) next.delete(name);
          else next.set(name, value);
        }
        return next;
      }, { replace: !step }),
  };
};

/** The open tab of a page, kept in the address as ?tab=. The first one is the default. */
export const useTab = (ids: string[]): [string, (id: string) => void] => {
  const { get, set } = useAddress();
  const tab = get("tab");
  return [tab !== null && ids.includes(tab) ? tab : ids[0], (id) => set({ tab: id })];
};
