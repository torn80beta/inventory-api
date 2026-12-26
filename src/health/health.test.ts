import request from 'supertest';
import { expect, test } from 'vitest';
import { createApp } from '../app.js';

test('GET /health reports that the server is running', async () => {
  const response = await request(createApp()).get('/health');

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: 'ok' });
});
