import { describe, expect, it } from 'vitest';
import { maskEmails } from '../../src/utils/maskEmails';

describe('maskEmails', () => {
  it('masks every address in a log line and keeps it valid JSON', () => {
    const line = JSON.stringify({ email: 'jane.doe@uni.edu', msg: 'Login failed:\nbob+x@mail.uni.edu, "é.li@uni.edu"' });
    expect(JSON.parse(maskEmails(line))).toEqual({
      email: 'j***@uni.edu',
      msg: 'Login failed:\nb***@mail.uni.edu, "é***@uni.edu"',
    });
  });

  it('leaves other text alone', () => {
    const line = 'at node_modules/pino@10.1.0/lib.js:3, user 42 @ 10.0.0.5';
    expect(maskEmails(line)).toBe(line);
  });
});
