import request from 'supertest';
import { expect, test } from 'vitest';
import { useTestApi } from '../testing/api.js';

const api = useTestApi();

test('GET /health reports that the server is running', async () => {
  const response = await request(api.app).get('/health');

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: 'ok' });
});
