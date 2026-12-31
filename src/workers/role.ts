export const ROLES = ['administrator', 'storekeeper'] as const;

export type Role = (typeof ROLES)[number];
