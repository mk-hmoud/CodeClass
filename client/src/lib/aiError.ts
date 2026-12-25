import { apiErrorMessage } from "@/lib/apiError";

/** Why the AI gave nothing: the server's reason, or else a guess from the status. */
export const aiErrorMessage = (error: unknown, notConfigured: string): string => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return apiErrorMessage(error, status === 503 ? notConfigured : "Couldn't reach the AI provider. Please try again.");
};
