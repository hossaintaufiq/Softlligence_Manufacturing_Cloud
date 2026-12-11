import bcrypt from 'bcryptjs';
import { badRequest } from '../core/errors';

export const hashPassword = (plain: string) => bcrypt.hashSync(plain, 10);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compareSync(plain, hash);

export function assertStrongPassword(plain: unknown): asserts plain is string {
  if (typeof plain !== 'string' || plain.length < 8 || !/[A-Za-z]/.test(plain) || !/\d/.test(plain)) {
    throw badRequest('Password needs at least 8 characters, with a letter and a number.', {
      password: 'At least 8 characters, with a letter and a number.',
    });
  }
}
