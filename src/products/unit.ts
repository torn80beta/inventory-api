export const UNITS = ['piece', 'kg', 'g', 'l', 'ml', 'm', 'pack'] as const;

export type Unit = (typeof UNITS)[number];

/** Whether quantities in the Unit can only be whole numbers. */
export function isWholeUnit(unit: Unit): boolean {
  return unit === 'piece' || unit === 'pack';
}
