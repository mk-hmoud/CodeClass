/** The server's own explanation of a refused request, or `fallback`. A server
 *  fault adds the request's id, which finds its lines in the server log. */
export const apiErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as { response?: { data?: { message?: unknown; requestId?: unknown } } })?.response?.data;
  const message = typeof data?.message === "string" && data.message ? data.message : fallback;
  return typeof data?.requestId === "string" ? `${message} (error code ${data.requestId})` : message;
};
