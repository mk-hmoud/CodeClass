import { decodeToken } from "@/lib/authToken";

export const CODE_DRAFT_PREFIX = "code-draft-";

export interface CodeDraft {
  code: string;
  language: string;
  assignmentId: number | string;
  problemId?: number | string;
  classroomId: number | string;
  /** Systems problems: every file the student can edit (`code` is empty). */
  files?: { path: string; content: string }[];
  lastSaved: string;
  assignmentTitle: string;
}

/**
 * Drafts are stored in localStorage, which on a shared lab machine is shared by
 * every student who signs in on that browser. Namespacing the key by the signed-in
 * user's id keeps one student from loading another's in-progress code. Derived
 * from the JWT so the signatures below stay unchanged for their callers.
 */
const currentUserScope = (): string => {
  const id = decodeToken(localStorage.getItem("token"))?.id;
  return id != null ? `u${id}-` : "anon-";
};

// Drafts go away on submit and on logout. This only clears out the forgotten
// ones; the due date plays no part, because late work can still be handed in.
const MAX_DRAFT_AGE_MS = 60 * 24 * 60 * 60 * 1000;

const isForgotten = (draft: CodeDraft): boolean =>
  Date.now() - new Date(draft.lastSaved).getTime() > MAX_DRAFT_AGE_MS;

// A draft belongs to a specific problem, not just an assignment: a multi-problem
// assignment has one editor (and one draft) per problem, so the key is scoped by
// both. Without a problemId (legacy callers / single-problem back-compat) the key
// omits the problem segment, matching drafts saved before this change.
const draftKeyFor = (
  assignmentId: number | string,
  problemId?: number | string
): string =>
  `${CODE_DRAFT_PREFIX}${currentUserScope()}${assignmentId}` +
  (problemId != null ? `-p${problemId}` : "");

/** Removes every code draft on this browser. Called on logout so the next
 *  student on a shared machine starts clean. */
export const clearAllCodeDrafts = (): void => {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CODE_DRAFT_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch (error) {
    console.error("Error clearing code drafts:", error);
  }
};

export const saveCodeDraft = (
  assignmentId: number | string,
  code: string,
  language: string,
  assignmentTitle: string,
  classroomId: number | string,
  problemId?: number | string,
  files?: CodeDraft["files"]
): boolean => {
  try {
    const draftKey = draftKeyFor(assignmentId, problemId);
    const draftData: CodeDraft = {
      code,
      language,
      assignmentId,
      problemId,
      classroomId, // Save classroomId
      files,
      lastSaved: new Date().toISOString(),
      assignmentTitle,
    };
    localStorage.setItem(draftKey, JSON.stringify(draftData));
    return true;
  } catch (error) {
    console.error("Error saving code draft:", error);
    return false;
  }
};

export const getCodeDraft = (
  assignmentId: number | string,
  problemId?: number | string
): CodeDraft | null => {
  try {
    const draftKey = draftKeyFor(assignmentId, problemId);
    const draftJson = localStorage.getItem(draftKey);
    if (!draftJson) return null;
    const draft = JSON.parse(draftJson) as CodeDraft;
    if (isForgotten(draft)) {
      localStorage.removeItem(draftKey);
      return null;
    }
    return draft;
  } catch (error) {
    console.error("Error retrieving code draft:", error);
    return null;
  }
};

export const removeCodeDraft = (
  assignmentId: number | string,
  problemId?: number | string
): void => {
  try {
    const draftKey = draftKeyFor(assignmentId, problemId);
    localStorage.removeItem(draftKey);
  } catch (error) {
    console.error("Error removing code draft:", error);
  }
};

export const getAllCodeDrafts = (): CodeDraft[] => {
  try {
    const drafts: CodeDraft[] = [];
    const prefix = `${CODE_DRAFT_PREFIX}${currentUserScope()}`;
    // The keys are collected first: removing one while counting skips the next.
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => !!k?.startsWith(prefix));
    for (const key of keys) {
      try {
        const draft = JSON.parse(localStorage.getItem(key) ?? "") as CodeDraft;
        if (isForgotten(draft)) localStorage.removeItem(key);
        else drafts.push(draft);
      } catch (e) {
        console.error("Invalid draft data:", e);
      }
    }
    return drafts.sort((a, b) => {
      const dateA = new Date(a.lastSaved).getTime();
      const dateB = new Date(b.lastSaved).getTime();
      return dateB - dateA;
    });
  } catch (error) {
    console.error("Error getting all code drafts:", error);
    return [];
  }
};
