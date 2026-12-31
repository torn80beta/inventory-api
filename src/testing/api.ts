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

export function getMe(api: TestApi, token: string) {
  return request(api.app)
    .get('/auth/me')
    .set('Authorization', `Bearer ${token}`);
}

export function logOut(api: TestApi, token: string) {
  return request(api.app)
    .post('/auth/logout')
    .set('Authorization', `Bearer ${token}`);
}

export function changePassword(api: TestApi, token: string, body: object) {
  return request(api.app)
    .put('/auth/password')
    .set('Authorization', `Bearer ${token}`)
    .send(body);
}
