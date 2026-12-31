import { z } from 'zod';

export const ROLES = ['administrator', 'storekeeper'] as const;

export type Role = (typeof ROLES)[number];

/** The Roles of one Worker: at least one, each counted once. */
export const rolesSchema = z
  .array(z.enum(ROLES))
  .min(1, 'must contain at least one Role')
  .transform((roles) => [...new Set(roles)]);
