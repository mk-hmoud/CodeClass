/**
 * The password rules the server enforces on /auth/change-password. Shared so a
 * form cannot accept a password the API will then reject, or -- as the Profile
 * page did -- claim success without checking anything at all.
 */
export const PASSWORD_REQS = [
  { id: "length", text: "At least 8 characters", regex: /.{8,}/ },
  { id: "lowercase", text: "Lowercase letter", regex: /[a-z]/ },
  { id: "uppercase", text: "Uppercase letter", regex: /[A-Z]/ },
  { id: "number", text: "Contains a number", regex: /\d/ },
  { id: "special", text: "Special character", regex: /[!@#$%^&*(),.?":{}|<>]/ },
] as const;

export const passwordMeetsAllRules = (password: string): boolean =>
  PASSWORD_REQS.every((r) => r.regex.test(password));

const GROUPS = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%*?"];

/** A random whole number below `max`; the few values that would favour some are drawn again. */
const randomBelow = (max: number): number => {
  const limit = Math.floor(2 ** 32 / max) * max;
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return n < limit ? n % max : randomBelow(max);
};

/** A random password that meets every rule, without letters that look alike. */
export const generatePassword = (length = 12): string => {
  const pick = (set: string) => set[randomBelow(set.length)];
  const chars = GROUPS.map(pick);
  while (chars.length < length) chars.push(pick(GROUPS.join("")));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};
