import type { ApiError } from './errors.js';

/**
 * Returns the ID from a path. Anything that is not a whole number cannot be an
 * ID, so it throws the error of the resource that is not found.
 */
export function parsePathId(
  id: string | string[],
  notFound: () => ApiError,
): number {
  // `Number` alone would also accept other notations, such as `0x1`. Express
  // types parameters as possible lists, but only wildcards produce those.
  if (typeof id !== 'string' || !/^[0-9]+$/.test(id)) throw notFound();
  return Number(id);
}
