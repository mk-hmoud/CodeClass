/**
 * Image-output results come back from the sandbox as data URLs. The sandbox
 * also runs the student's program, so treat the value as untrusted: only an
 * inline image is ever used as an <img src> or a download link. React 18 does
 * not block `javascript:` hrefs, so this check is what keeps a crafted result
 * from becoming a script link in an instructor's browser.
 */
export const safeImageUrl = (value: string | null | undefined): string | undefined =>
  typeof value === "string" && /^data:image\/(png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/=\s]*$/.test(value)
    ? value
    : undefined;
