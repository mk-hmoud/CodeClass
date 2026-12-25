/** A login token like the server's: base64url, UTF-8, signature not checked here. */
export const makeToken = (user: Record<string, unknown>): string => {
  const encode = (value: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  return `${encode({ alg: "HS256" })}.${encode(user)}.signature`;
};
