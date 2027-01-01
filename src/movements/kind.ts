export const MOVEMENT_KINDS = ['receipt'] as const;

export type MovementKind = (typeof MOVEMENT_KINDS)[number];
