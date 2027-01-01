/** Why an Issue took goods out of the shop. */
export const REASONS = ['sale', 'damage', 'loss', 'other'] as const;

export type Reason = (typeof REASONS)[number];
