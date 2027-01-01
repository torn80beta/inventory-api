import { beforeEach, expect, test } from 'vitest';
import {
  createProduct,
  getMovements,
  getProduct,
  getToken,
  recordIssue,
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

// Olena is only an Administrator and Taras is only a Storekeeper. The shop has
// 10 kg of coffee.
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
  coffeeId = await addProduct('COF-1', 'kg', 10);
});

/** Creates a Product and records a Receipt of the quantity for it. */
async function addProduct(
  sku: string,
  unit: string,
  quantity: number,
): Promise<number> {
  const product = await createProduct(api, tarasToken, {
    name: 'Goods',
    sku,
    unit,
  });
  const { id } = product.body as { id: number };
  const receipt = await recordReceipt(api, tarasToken, id, { quantity });
  expect(receipt.status).toBe(201);
  return id;
}

async function getStock(productId: number): Promise<number> {
  const response = await getProduct(api, tarasToken, productId);
  return (response.body as { stock: number }).stock;
}

async function getHistory(productId: number): Promise<object[]> {
  const response = await getMovements(api, tarasToken, productId);
  return (response.body as { movements: object[] }).movements;
}

test('a recorded Issue is returned with its Reason, author and time, and the Stock falls by its quantity', async () => {
  const before = Date.now();
  const response = await recordIssue(api, tarasToken, coffeeId, {
    quantity: 1.5,
    reason: 'sale',
    // The server sets these itself.
    recordedAt: '2020-01-01T00:00:00.000Z',
    recordedBy: { id: 1, displayName: 'Olena Kovalenko' },
  });
  const after = Date.now();

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number) as number,
    productId: coffeeId,
    kind: 'issue',
    quantity: 1.5,
    recordedAt: expect.any(String) as string,
    recordedBy: { id: tarasId, displayName: 'Taras Melnyk' },
    stockAfter: 8.5,
    reason: 'sale',
    comment: null,
    reversedBy: null,
  });
  const { recordedAt } = response.body as { recordedAt: string };
  const time = new Date(recordedAt);
  expect(time.toISOString()).toBe(recordedAt);
  expect(time.getTime()).toBeGreaterThanOrEqual(before);
  expect(time.getTime()).toBeLessThanOrEqual(after);
  expect(await getStock(coffeeId)).toBe(8.5);
});

test('exactly all of the Stock can be issued, but not slightly more', async () => {
  // Added up as binary fractions, these would exceed 0.3.
  const teaId = await addProduct('TEA-1', 'kg', 0.1);
  await recordReceipt(api, tarasToken, teaId, { quantity: 0.2 });
  const history = await getHistory(teaId);

  const tooMuch = await recordIssue(api, tarasToken, teaId, {
    quantity: 0.301,
    reason: 'sale',
  });
  expect(tooMuch.status).toBe(409);
  expect(tooMuch.body).toEqual({
    error: {
      code: 'insufficient_stock',
      message: expect.any(String) as string,
    },
  });
  expect(await getStock(teaId)).toBe(0.3);
  expect(await getHistory(teaId)).toEqual(history);

  const all = await recordIssue(api, tarasToken, teaId, {
    quantity: 0.3,
    reason: 'sale',
  });
  expect(all.status).toBe(201);
  expect(all.body).toMatchObject({ quantity: 0.3, stockAfter: 0 });
  expect(await getStock(teaId)).toBe(0);
});

test('of simultaneous Issues that together exceed the Stock, only those that fit are recorded', async () => {
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      recordIssue(api, tarasToken, coffeeId, { quantity: 4, reason: 'sale' }),
    ),
  );

  expect(responses.map(({ status }) => status).sort()).toEqual([
    201, 201, 409, 409, 409,
  ]);
  expect(await getStock(coffeeId)).toBe(2);
  expect(await getHistory(coffeeId)).toMatchObject([
    { kind: 'issue', stockAfter: 2 },
    { kind: 'issue', stockAfter: 6 },
    { kind: 'receipt', stockAfter: 10 },
  ]);
});

test.each(['sale', 'damage', 'loss'])(
  'an Issue with the Reason %s cannot have a comment',
  async (reason) => {
    const rejected = await recordIssue(api, tarasToken, coffeeId, {
      quantity: 1,
      reason,
      comment: 'Torn bag',
    });
    expect(rejected.status).toBe(400);
    expect(rejected.body).toMatchObject({ error: { code: 'invalid_input' } });
    expect(await getStock(coffeeId)).toBe(10);

    // An empty comment counts as absent.
    const recorded = await recordIssue(api, tarasToken, coffeeId, {
      quantity: 1,
      reason,
      comment: '  ',
    });
    expect(recorded.status).toBe(201);
    expect(recorded.body).toMatchObject({ reason, comment: null });
  },
);

test('an Issue with the Reason other can have a comment of up to 500 characters', async () => {
  for (const [comment, expected] of [
    [undefined, null],
    [null, null],
    ['  ', null],
    // Spaces around the text do not count.
    [` ${'A'.repeat(500)} `, 'A'.repeat(500)],
  ]) {
    const response = await recordIssue(api, tarasToken, coffeeId, {
      quantity: 1,
      reason: 'other',
      comment,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ reason: 'other', comment: expected });
  }
});

test.each([
  { reason: undefined },
  { reason: null },
  { reason: '' },
  { reason: 'theft' },
  { reason: 'Sale' },
  { quantity: undefined },
  { quantity: null },
  { quantity: '1' },
  { quantity: 0 },
  { quantity: -1 },
  { quantity: 0.0001 },
  { quantity: 1.2345 },
  { quantity: 1_000_000.001 },
  { comment: 'A'.repeat(501) },
  { comment: 5 },
])('recording an Issue with %j is invalid input', async (change) => {
  const response = await recordIssue(api, tarasToken, coffeeId, {
    quantity: 1,
    reason: 'other',
    ...change,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
  expect(await getStock(coffeeId)).toBe(10);
});

test.each(['piece', 'pack'])(
  'a fraction of the Unit %s cannot be issued',
  async (unit) => {
    const id = await addProduct('CUP-1', unit, 5);

    const response = await recordIssue(api, tarasToken, id, {
      quantity: 0.5,
      reason: 'sale',
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
    expect(await getStock(id)).toBe(5);
  },
);

test('Issues and Receipts share one history with the Stock after each of them', async () => {
  const issue = await recordIssue(api, tarasToken, coffeeId, {
    quantity: 2.5,
    reason: 'damage',
  });
  const receipt = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 1,
  });
  const last = await recordIssue(api, tarasToken, coffeeId, {
    quantity: 0.2,
    reason: 'other',
    comment: 'Tasting',
  });

  const history = await getHistory(coffeeId);
  expect(history.slice(0, 3)).toEqual([last.body, receipt.body, issue.body]);
  expect(history).toMatchObject([
    { kind: 'issue', stockAfter: 8.3, reason: 'other', comment: 'Tasting' },
    { kind: 'receipt', stockAfter: 8.5 },
    { kind: 'issue', stockAfter: 7.5, reason: 'damage' },
    { kind: 'receipt', stockAfter: 10 },
  ]);
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'recording an Issue for the unknown Product ID %s is not found',
  async (id) => {
    const response = await recordIssue(api, tarasToken, id, {
      quantity: 1,
      reason: 'sale',
    });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'product_not_found', message: 'The Product is not found' },
    });
  },
);

test('a Worker without the Storekeeper Role cannot record an Issue', async () => {
  const response = await recordIssue(api, olenaToken, coffeeId, {
    quantity: 1,
    reason: 'sale',
  });

  expect(response.status).toBe(403);
  expect(response.body).toMatchObject({ error: { code: 'forbidden' } });
  expect(await getStock(coffeeId)).toBe(10);
});
