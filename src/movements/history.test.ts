import request from 'supertest';
import { beforeEach, expect, test } from 'vitest';
import {
  createProduct,
  deactivateWorker,
  getMovements,
  getToken,
  recordReceipt,
  registerWorker,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const TARAS_PASSWORD = 'battery staple 2';
let olenaToken: string;
let tarasToken: string;
let tarasId: number;
let coffeeId: number;

interface Page {
  movements: { id: number; quantity: number; stockAfter: number }[];
  nextBefore: number | null;
}

// Olena is only an Administrator and Taras is only a Storekeeper.
beforeEach(async () => {
  await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
  olenaToken = await getToken(api, 'Olena', PASSWORD);
  const taras = await registerWorker(api, olenaToken, {
    username: 'Taras',
    displayName: 'Taras Melnyk',
    password: TARAS_PASSWORD,
    roles: ['storekeeper'],
  });
  tarasId = (taras.body as { id: number }).id;
  tarasToken = await getToken(api, 'Taras', TARAS_PASSWORD);
  coffeeId = await addProduct('COF-1');
});

async function addProduct(sku: string): Promise<number> {
  const response = await createProduct(api, tarasToken, {
    name: 'Goods',
    sku,
    unit: 'kg',
  });
  return (response.body as { id: number }).id;
}

/** Records a Receipt and returns the Movement. */
async function receive(productId: number, quantity: number): Promise<object> {
  const response = await recordReceipt(api, tarasToken, productId, {
    quantity,
  });
  expect(response.status).toBe(201);
  return response.body as object;
}

async function getPage(query: object): Promise<Page> {
  const response = await getMovements(api, tarasToken, coffeeId, query);
  expect(response.status).toBe(200);
  return response.body as Page;
}

test('the history has the Movements of one Product from newest to oldest', async () => {
  const teaId = await addProduct('TEA-1');
  const empty = await getMovements(api, tarasToken, coffeeId);
  expect(empty.status).toBe(200);
  expect(empty.body).toEqual({ movements: [], nextBefore: null });

  const first = await receive(coffeeId, 0.1);
  await receive(teaId, 5);
  const second = await receive(coffeeId, 0.2);
  const third = await receive(coffeeId, 1);

  const response = await getMovements(api, tarasToken, coffeeId);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    movements: [third, second, first],
    nextBefore: null,
  });
  expect(response.body).toMatchObject({
    movements: [{ stockAfter: 1.3 }, { stockAfter: 0.3 }, { stockAfter: 0.1 }],
  });
});

test('pages neither repeat nor skip Movements when another is recorded between them', async () => {
  for (const quantity of [1, 2, 3, 4]) await receive(coffeeId, quantity);

  const first = await getPage({ limit: 2 });
  await receive(coffeeId, 5);
  const second = await getPage({ limit: 2, before: first.nextBefore });

  expect(first.nextBefore).toBe(first.movements[1].id);
  expect(first.movements).toMatchObject([
    { quantity: 4, stockAfter: 10 },
    { quantity: 3, stockAfter: 6 },
  ]);
  // The last page is full, but nothing is left after it.
  expect(second.nextBefore).toBeNull();
  expect(second.movements).toMatchObject([
    { quantity: 2, stockAfter: 3 },
    { quantity: 1, stockAfter: 1 },
  ]);
});

test('a page has 50 Movements by default and up to 200 on request', async () => {
  for (let count = 0; count < 201; count++) await receive(coffeeId, 1);

  expect((await getPage({})).movements).toHaveLength(50);
  expect((await getPage({ limit: 1 })).movements).toHaveLength(1);
  const largest = await getPage({ limit: 200 });
  expect(largest.movements).toHaveLength(200);
  const rest = await getPage({ limit: 200, before: largest.nextBefore });
  expect(rest).toMatchObject({
    movements: [{ stockAfter: 1 }],
    nextBefore: null,
  });
});

test.each([
  'limit=0',
  'limit=201',
  'limit=1.5',
  'limit=-1',
  'limit=abc',
  'limit=0x1',
  'limit=',
  'limit=1&limit=2',
  'before=abc',
  'before=1.5',
  'before=-1',
  'before=',
])('getting the history with %s is invalid input', async (query) => {
  const response = await getMovements(api, tarasToken, `${coffeeId}`).query(
    query,
  );

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'getting the history of the unknown Product ID %s is not found',
  async (id) => {
    const response = await getMovements(api, tarasToken, id);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'product_not_found', message: 'The Product is not found' },
    });
  },
);

test('a Worker without the Storekeeper Role sees Movements of a deactivated Worker under their name', async () => {
  await receive(coffeeId, 1);
  expect((await deactivateWorker(api, olenaToken, tarasId)).status).toBe(200);

  const response = await getMovements(api, olenaToken, coffeeId);

  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({
    movements: [{ recordedBy: { id: tarasId, displayName: 'Taras Melnyk' } }],
  });
});

test.each([
  ['post', '/products/1/receipts'],
  ['post', '/products/1/issues'],
  ['post', '/movements/1/reverse'],
  ['get', '/products/1/movements'],
] as const)('%s %s requires a valid token', async (method, path) => {
  const response = await request(api.app)[method](path);

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: 'unauthenticated' } });
});
