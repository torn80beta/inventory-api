import { expect, test } from 'vitest';
import { logIn, useTestApi } from '../testing/api.js';
import { createAdministrator } from './create-administrator.js';

const api = useTestApi();

const olena = {
  username: 'Olena.K',
  displayName: 'Olena Kovalenko',
  password: 'correct horse 1',
};

test('creates a Worker who can log in and holds the Administrator Role', async () => {
  await createAdministrator(api.db, olena);

  const response = await logIn(api, 'Olena.K', 'correct horse 1');

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    worker: {
      username: 'Olena.K',
      displayName: 'Olena Kovalenko',
      roles: ['administrator'],
      active: true,
    },
  });
});

test('creates another Administrator when one already exists', async () => {
  await createAdministrator(api.db, olena);
  await createAdministrator(api.db, { ...olena, username: 'taras' });

  expect((await logIn(api, 'taras', olena.password)).status).toBe(200);
});

test('rejects a username that is taken in another letter case', async () => {
  await createAdministrator(api.db, olena);

  await expect(
    createAdministrator(api.db, { ...olena, username: 'oLENA.k' }),
  ).rejects.toThrow(/taken/);
});

test.each(['abc', 'a.b-c_9', 'x'.repeat(32)])(
  'accepts the username %j',
  async (username) => {
    await expect(
      createAdministrator(api.db, { ...olena, username }),
    ).resolves.toMatchObject({ username });
  },
);

test.each([
  '',
  'ab',
  'x'.repeat(33),
  'olena k',
  'олена',
  'olena@shop',
  'abc\n',
])('rejects the username %j', async (username) => {
  await expect(
    createAdministrator(api.db, { ...olena, username }),
  ).rejects.toThrow(/username/);
});

test.each(['', '   '])('rejects the display name %j', async (displayName) => {
  await expect(
    createAdministrator(api.db, { ...olena, displayName }),
  ).rejects.toThrow(/displayName/);
});

test.each(['abcdefg1', 'a1' + 'ї'.repeat(126), '  пароль z 7 🔑  '])(
  'accepts the password %j exactly as typed',
  async (password) => {
    await createAdministrator(api.db, { ...olena, password });

    expect((await logIn(api, olena.username, password)).status).toBe(200);
  },
);

test.each([
  'abcdef1',
  'a1' + 'x'.repeat(127),
  'abcdefgh',
  '12345678',
  'пароль123',
])('rejects the password %j', async (password) => {
  await expect(
    createAdministrator(api.db, { ...olena, password }),
  ).rejects.toThrow(/password/);
});
