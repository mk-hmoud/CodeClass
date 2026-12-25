import { Request } from 'express';
import { z } from 'zod';
import { badRequest } from './errors';

const MAX_ID = 2147483647; // Postgres INT

/** The id in a URL or body, or a 400 when it cannot be one. */
export const parseId = (value: unknown, resource: string): number => {
  const id = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0 || id > MAX_ID) throw badRequest(`Invalid ${resource} ID`);
  return id;
};

// ── Fields ────────────────────────────────────────────────────────────────────
// Labels start the message the user reads: "A title" -> "A title is required."

/** The size of the VARCHAR(255) columns. */
export const NAME_LENGTH = 255;

export const id = (resource: string) => z.unknown().transform((value) => parseId(value, resource));

/** Text that must be there but may be empty. */
export const text = (label: string, max = Infinity) =>
  z
    .string({ invalid_type_error: `${label} must be text.`, required_error: `${label} is required.` })
    .max(max, `${label} can have at most ${max} characters.`)
    // Postgres cannot store this character.
    .refine((s) => !s.includes('\0'), `${label} contains a character that cannot be saved.`);

/** Text that may be left out, null or empty. */
export const optionalText = (label: string, max = Infinity) => text(label, max).nullish();

/** Text with something in it besides spaces. */
export const requiredText = (label: string, max = Infinity) =>
  text(label, max).refine((s) => s.trim() !== '', `${label} is required.`);

/** A moment, as the text the client sent; null when left out or empty. */
export const optionalDate = (label: string) =>
  z
    .string({ invalid_type_error: `${label} is not a valid date.` })
    .refine((s) => !s || !Number.isNaN(Date.parse(s)), `${label} is not a valid date.`)
    .nullish()
    .transform((s) => s || null);

/**
 * The request's body, checked against `schema`: unknown fields are dropped, and
 * a body that does not fit is refused with the first problem found.
 */
export const bodyOf = <S extends z.ZodTypeAny>(req: Request, schema: S): z.output<S> => {
  const result = schema.safeParse(req.body ?? {});
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  // zod's own words do not say which field they are about.
  const isOwnMessage = issue.message !== z.defaultErrorMap(issue, { data: undefined, defaultError: '' }).message;
  throw badRequest(
    isOwnMessage ? issue.message
    : issue.path.length > 0 ? `"${issue.path.join('.')}" is not valid: ${issue.message}.`
    : 'The request is not valid.'
  );
};
