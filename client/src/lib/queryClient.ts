import { QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: {
      /** Told to the user when this cannot be loaded, for data whose page has no
       *  place for a LoadError. */
      failed?: string;
    };
  }
}

/** The server understood the request and said no, so asking again is pointless. */
const isRefusal = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status !== undefined && status < 500;
};

export const makeQueryClient = () => new QueryClient({
  queryCache: new QueryCache({
    onError: (_error, query) => {
      if (query.state.data !== undefined) {
        toast.error("This page could not be updated, so it may show older information.", { id: "not-updated" });
      } else if (query.meta?.failed) {
        toast.error(query.meta.failed);
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (failures, error) => failures < 1 && !isRefusal(error),
      // Coming back to the tab must not change a page someone is working on.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      // Try even if the browser thinks it is offline: the server may be on the
      // same network. Otherwise the page would wait without saying why.
      networkMode: "always",
    },
  },
});

/** What the pages have loaded. Emptied whenever somebody signs in or out. */
export const queryClient = makeQueryClient();
