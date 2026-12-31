import request from 'supertest';
import { afterEach, expect, test, vi } from 'vitest';
import { logIn, useTestApi } from './testing/api.js';
import { createAdministrator } from './workers/create-administrator.js';

const api = useTestApi();

afterEach(() => {
  vi.restoreAllMocks();
});

test.each([
  ['GET', '/unknown'],
  ['POST', '/unknown'],
  ['GET', '/auth/login'],
  ['GET', '/auth/me'],
])('%s %s without a token returns 401', async (method, path) => {
  const response = await request(api.app)[method === 'GET' ? 'get' : 'post'](
    path,
  );

  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: 'unauthenticated', message: 'A valid token is required' },
  });
});

test('malformed JSON sent to an unknown path without a token returns 401', async () => {
  const response = await request(api.app)
    .post('/unknown')
    .type('json')
    .send('{');

  expect(response.status).toBe(401);
});

test('an unknown path with a token returns 404', async () => {
  await createAdministrator(api.db, {
    username: 'olena',
    displayName: 'Olena',
    password: 'correct horse 1',
  });
  const login = await logIn(api, 'olena', 'correct horse 1');
  const { token } = login.body as { token: string };

  const response = await request(api.app)
    .get('/unknown')
    .set('Authorization', `Bearer ${token}`);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({
    error: { code: 'not_found', message: 'Not found' },
  });
});

test('malformed JSON uses the error format without repeating the input', async () => {
  const response = await request(api.app)
    .post('/auth/login')
    .type('json')
    .send('{"password": secret');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: 'invalid_json',
      message: 'The request body is not valid JSON',
    },
  });
});

test('a request body that is too large uses the error format', async () => {
  const response = await logIn(api, 'olena', 'x'.repeat(200_000));

  expect(response.status).toBe(413);
  expect(response.body).toEqual({
    error: {
      code: 'invalid_request',
      message: 'The request body cannot be read',
    },
  });
});

test('a corrupt compressed request body uses the error format', async () => {
  const response = await request(api.app)
    .post('/auth/login')
    .type('json')
    .set('Content-Encoding', 'gzip')
    .send('{"username":"olena"}');

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: {
      code: 'invalid_request',
      message: 'The request body cannot be read',
    },
  });
});

test('an unexpected failure is logged but not described to the client', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  api.db.$client.close();

  const response = await logIn(api, 'olena', 'correct horse 1');

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: 'internal_error', message: 'Something went wrong' },
  });
  expect(log).toHaveBeenCalled();
});
