import { errors, jwtVerify, SignJWT } from 'jose';
import type { Session } from './session.js';

const ALGORITHM = 'HS256';

export function signToken(session: Session, secret: string): Promise<string> {
  return new SignJWT({ sid: session.id })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(session.workerId))
    .setIssuedAt(session.startedAt)
    .setExpirationTime(session.expiresAt)
    .sign(encodeSecret(secret));
}

/** Returns the session ID, or `undefined` if the token is not valid. */
export async function verifyToken(
  token: string,
  secret: string,
): Promise<string | undefined> {
  try {
    const { payload } = await jwtVerify<{ sid: string }>(
      token,
      encodeSecret(secret),
      { algorithms: [ALGORITHM], requiredClaims: ['sid', 'exp'] },
    );
    return payload.sid;
  } catch (error) {
    if (error instanceof errors.JOSEError) return undefined;
    throw error;
  }
}

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}
