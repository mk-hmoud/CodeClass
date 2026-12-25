// The first part steps over JSON escapes, so the n of "\n" is not taken for
// the start of an address that follows it.
const EMAIL = /\\(?:u[0-9a-f]{4}|.)|([\p{L}\p{N}])[\p{L}\p{N}._%+'-]*@([\p{L}\p{N}.-]+\.\p{L}{2,})/gu;

/** "jane.doe@uni.edu" becomes "j***@uni.edu", wherever it appears in a log line. */
export const maskEmails = (line: string): string =>
  line.replace(EMAIL, (match, first?: string, domain?: string) => (first ? `${first}***@${domain}` : match));
