import { expect, test } from 'vitest';
import { loadConfig, loadDatabaseConfig } from './config.js';

const JWT_SECRET = 'a-signing-secret-of-32-characters';

test('uses defaults for everything except the signing secret', () => {
  expect(loadConfig({ JWT_SECRET })).toEqual({
    port: 3000,
    databasePath: './data/inventory.db',
    jwtSecret: JWT_SECRET,
  });
});

test('reads the port and database path from the environment', () => {
  expect(
    loadConfig({ JWT_SECRET, PORT: '8080', DATABASE_PATH: '/tmp/shop.db' }),
  ).toEqual({
    port: 8080,
    databasePath: '/tmp/shop.db',
    jwtSecret: JWT_SECRET,
  });
});

test.each(['abc', '', '0', '70000', '80.5'])(
  'rejects PORT=%j with an error naming the variable',
  (port) => {
    expect(() => loadConfig({ JWT_SECRET, PORT: port })).toThrow(/PORT/);
  },
);

test('rejects an empty DATABASE_PATH with an error naming the variable', () => {
  expect(() => loadConfig({ JWT_SECRET, DATABASE_PATH: '' })).toThrow(
    /DATABASE_PATH/,
  );
});

test.each([undefined, '', 'x'.repeat(31)])(
  'rejects JWT_SECRET=%j with an error naming the variable',
  (secret) => {
    expect(() => loadConfig({ JWT_SECRET: secret })).toThrow(/JWT_SECRET/);
  },
);

test('accepts a signing secret of exactly 32 characters', () => {
  const secret = 'x'.repeat(32);

  expect(loadConfig({ JWT_SECRET: secret }).jwtSecret).toBe(secret);
});

test('reads the database settings without a signing secret', () => {
  expect(loadDatabaseConfig({ DATABASE_PATH: '/tmp/shop.db' })).toEqual({
    databasePath: '/tmp/shop.db',
  });
});
