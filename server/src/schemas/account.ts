import { z } from 'zod';
import { NAME_LENGTH, optionalText, requiredText } from '../utils/input';
import { passwordProblem } from '../utils/password';

const newPassword = requiredText('A new password').superRefine((password, ctx) => {
  const problem = passwordProblem(password);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});

export const credentials = z.object({ email: requiredText('An email'), password: requiredText('A password') });

export const ownPasswordChange = z.object({ currentPassword: requiredText('Your current password'), newPassword });
export const passwordChange = z.object({ newPassword });

export const newUser = z.object({
  first_name: requiredText('A first name', NAME_LENGTH),
  last_name: optionalText('A last name', NAME_LENGTH),
  email: requiredText('An email', NAME_LENGTH).refine((s) => /^[^\s@]+@[^\s@]+$/.test(s), 'That is not a valid email address.'),
  password: newPassword,
  role: z.enum(['instructor', 'student'], { message: 'The role must be instructor or student.' }),
});

export const maintenance = z.object({ enabled: z.boolean({ message: 'enabled must be true or false.' }) });
