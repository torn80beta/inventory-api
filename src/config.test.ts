import { expect, test } from 'vitest';
import { loadConfig } from './config.js';

test('uses defaults when no variables are set', () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: './data/inventory.db',
  });
});

test('reads the port and database path from the environment', () => {
  expect(loadConfig({ PORT: '8080', DATABASE_PATH: '/tmp/shop.db' })).toEqual({
    port: 8080,
    databasePath: '/tmp/shop.db',
  });
});

test.each(['abc', '', '0', '70000', '80.5'])(
  'rejects PORT=%j with an error naming the variable',
  (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  },
);

test('rejects an empty DATABASE_PATH with an error naming the variable', () => {
  expect(() => loadConfig({ DATABASE_PATH: '' })).toThrow(/DATABASE_PATH/);
});
