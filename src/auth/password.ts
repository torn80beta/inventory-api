import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';
import { z } from 'zod';

export const passwordSchema = z
  .string()
  .regex(/^.{8,128}$/su, 'must be 8 to 128 characters long')
  .regex(/[A-Za-z]/, 'must contain a Latin letter')
  .regex(/[0-9]/, 'must contain a digit');

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
// One of the equivalent scrypt settings recommended by OWASP, chosen for its
// low memory use (16 MiB). Changing it invalidates every stored password.
const SCRYPT_OPTIONS: ScryptOptions = { N: 2 ** 14, r: 8, p: 5 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt);
  return `${salt.toString('base64')}:${key.toString('base64')}`;
}

/**
 * Without a stored hash the password never matches, but checking it takes as
 * long as usual, so response time does not reveal that a username is unknown.
 */
export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
): Promise<boolean> {
  if (storedHash === undefined) {
    await deriveKey(password, randomBytes(SALT_LENGTH));
    return false;
  }
  const [salt, key] = storedHash
    .split(':')
    .map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await deriveKey(password, salt), key);
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // The same letter, such as "ї", can be encoded in different ways depending
    // on the device, so passwords are normalised first.
    scrypt(
      password.normalize('NFC'),
      salt,
      KEY_LENGTH,
      SCRYPT_OPTIONS,
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}
