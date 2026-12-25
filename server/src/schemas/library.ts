import { z } from 'zod';
import { id, NAME_LENGTH, optionalText, requiredText } from '../utils/input';

const name = requiredText('A name', NAME_LENGTH);
const description = optionalText('The description');
const problemIds = z.array(id('problem'), { message: 'Expected a list of problems.' });

export const library = z.object({
  name,
  description,
  files: z
    .array(z.object({ languageId: id('language'), content: requiredText('The library code') }))
    .refine((files) => new Set(files.map((f) => f.languageId)).size === files.length, 'A library can have one file per language.')
    .nullish(),
});
export type LibraryInput = z.output<typeof library>;

export const schemaLibrary = z.object({ name, description, setupSql: requiredText('The setup SQL') });
export type SchemaLibraryInput = z.output<typeof schemaLibrary>;

export const collection = z.object({ name: requiredText('A collection name', NAME_LENGTH).transform((s) => s.trim()) });
export const collectionProblems = z.object({ problemIds });
