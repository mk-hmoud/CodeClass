import { z } from 'zod';
import { NAME_LENGTH, optionalText, requiredText } from '../utils/input';
import { networkProblem } from '../utils/networks';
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

export const labLimit = z.object({
  networks: z
    .array(z.string().trim().superRefine((network, ctx) => {
      const problem = networkProblem(network);
      if (problem) ctx.addIssue({ code: 'custom', message: problem });
    }), { message: 'Expected a list of addresses.' })
    .max(100, 'At most 100 addresses.')
    .transform((networks) => [...new Set(networks)]),
  enforced: z.boolean({ message: 'enforced must be true or false.' }),
}).refine((limit) => !limit.enforced || limit.networks.length > 0, 'Add the address of a lab first. Without one, every student would be refused.');
