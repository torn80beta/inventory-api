import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach } from 'vitest';
import { createApp } from '../app.js';
import { openDatabase, type Database } from '../db/database.js';

export const JWT_SECRET = 'a-signing-secret-used-only-in-tests';

export interface TestApi {
  readonly app: Express;
  readonly db: Database;
}

/** Gives every test in the file its own application and temporary database. */
export function useTestApi(): TestApi {
  let directory: string;
  let db: Database;
  let app: Express;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'inventory-api-'));
    db = openDatabase(join(directory, 'inventory.db'));
    app = createApp({ db, jwtSecret: JWT_SECRET });
  });

  afterEach(() => {
    db.$client.close();
    rmSync(directory, { recursive: true });
  });

  return {
    get app() {
      return app;
    },
    get db() {
      return db;
    },
  };
}

export function logIn(api: TestApi, username: string, password: string) {
  return request(api.app).post('/auth/login').send({ username, password });
}

/** Logs in and returns the token of the new session. */
export async function getToken(
  api: TestApi,
  username: string,
  password: string,
): Promise<string> {
  const response = await logIn(api, username, password);
  return (response.body as { token: string }).token;
}

export function getMe(api: TestApi, token: string) {
  return authorize(request(api.app).get('/auth/me'), token);
}

export function logOut(api: TestApi, token: string) {
  return authorize(request(api.app).post('/auth/logout'), token);
}

export function changePassword(api: TestApi, token: string, body: object) {
  return authorize(request(api.app).put('/auth/password'), token).send(body);
}

export function registerWorker(api: TestApi, token: string, body: object) {
  return authorize(request(api.app).post('/workers'), token).send(body);
}

export function listWorkers(api: TestApi, token: string) {
  return authorize(request(api.app).get('/workers'), token);
}

export function getWorker(api: TestApi, token: string, id: number | string) {
  return authorize(request(api.app).get(`/workers/${id}`), token);
}

export function replaceRoles(
  api: TestApi,
  token: string,
  id: number | string,
  body: object,
) {
  return authorize(request(api.app).put(`/workers/${id}/roles`), token).send(
    body,
  );
}

export function resetPassword(
  api: TestApi,
  token: string,
  id: number | string,
  body: object,
) {
  return authorize(request(api.app).put(`/workers/${id}/password`), token).send(
    body,
  );
}

export function deactivateWorker(
  api: TestApi,
  token: string,
  id: number | string,
) {
  return authorize(request(api.app).post(`/workers/${id}/deactivate`), token);
}

export function activateWorker(
  api: TestApi,
  token: string,
  id: number | string,
) {
  return authorize(request(api.app).post(`/workers/${id}/activate`), token);
}

export function createProduct(api: TestApi, token: string, body: object) {
  return authorize(request(api.app).post('/products'), token).send(body);
}

export function listProducts(api: TestApi, token: string) {
  return authorize(request(api.app).get('/products'), token);
}

export function getProduct(api: TestApi, token: string, id: number | string) {
  return authorize(request(api.app).get(`/products/${id}`), token);
}

export function changeProductDetails(
  api: TestApi,
  token: string,
  id: number | string,
  body: object,
) {
  return authorize(request(api.app).put(`/products/${id}`), token).send(body);
}

export function deactivateProduct(
  api: TestApi,
  token: string,
  id: number | string,
) {
  return authorize(request(api.app).post(`/products/${id}/deactivate`), token);
}

export function activateProduct(
  api: TestApi,
  token: string,
  id: number | string,
) {
  return authorize(request(api.app).post(`/products/${id}/activate`), token);
}

export function recordReceipt(
  api: TestApi,
  token: string,
  productId: number | string,
  body: object,
) {
  return authorize(
    request(api.app).post(`/products/${productId}/receipts`),
    token,
  ).send(body);
}

export function recordIssue(
  api: TestApi,
  token: string,
  productId: number | string,
  body: object,
) {
  return authorize(
    request(api.app).post(`/products/${productId}/issues`),
    token,
  ).send(body);
}

export function reverseMovement(
  api: TestApi,
  token: string,
  id: number | string,
) {
  return authorize(request(api.app).post(`/movements/${id}/reverse`), token);
}

/** Gets one page of the history; `query` holds `limit` and `before`. */
export function getMovements(
  api: TestApi,
  token: string,
  productId: number | string,
  query: object = {},
) {
  return authorize(
    request(api.app).get(`/products/${productId}/movements`),
    token,
  ).query(query);
}

export function authorize(pending: request.Test, token: string): request.Test {
  return pending.set('Authorization', `Bearer ${token}`);
}
