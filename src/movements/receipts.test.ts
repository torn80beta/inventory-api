import { beforeEach, expect, test } from 'vitest';
import {
  createProduct,
  getProduct,
  getToken,
  listProducts,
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
  coffeeId = await addProduct('COF-1', 'kg');
});

async function addProduct(sku: string, unit: string): Promise<number> {
  const response = await createProduct(api, tarasToken, {
    name: 'Goods',
    sku,
    unit,
  });
  return (response.body as { id: number }).id;
}

async function getStock(productId: number): Promise<number> {
  const response = await getProduct(api, tarasToken, productId);
  return (response.body as { stock: number }).stock;
}

test('a recorded Receipt is returned with its author and time, and the Stock grows by its quantity', async () => {
  const before = Date.now();
  const response = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 1.5,
    deliveryNote: ' DN-7 ',
    comment: ' Opening stock ',
    // The server sets these itself.
    recordedAt: '2020-01-01T00:00:00.000Z',
    recordedBy: { id: 1, displayName: 'Olena Kovalenko' },
  });
  const after = Date.now();

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number) as number,
    productId: coffeeId,
    kind: 'receipt',
    quantity: 1.5,
    recordedAt: expect.any(String) as string,
    recordedBy: { id: tarasId, displayName: 'Taras Melnyk' },
    stockAfter: 1.5,
    deliveryNote: 'DN-7',
    comment: 'Opening stock',
    reversedBy: null,
  });
  const { recordedAt } = response.body as { recordedAt: string };
  const time = new Date(recordedAt);
  expect(time.toISOString()).toBe(recordedAt);
  expect(time.getTime()).toBeGreaterThanOrEqual(before);
  expect(time.getTime()).toBeLessThanOrEqual(after);
  expect(await getStock(coffeeId)).toBe(1.5);
});

test('the Stock of each Product is the exact sum of its own Receipts', async () => {
  const teaId = await addProduct('TEA-1', 'kg');
  const emptyId = await addProduct('EMPTY', 'kg');

  await recordReceipt(api, tarasToken, coffeeId, { quantity: 0.1 });
  await recordReceipt(api, tarasToken, teaId, { quantity: 5 });
  const last = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 0.2,
  });

  expect(last.body).toMatchObject({ quantity: 0.2, stockAfter: 0.3 });
  expect(await getStock(coffeeId)).toBe(0.3);
  expect((await listProducts(api, tarasToken)).body).toMatchObject([
    { id: coffeeId, stock: 0.3 },
    { id: teaId, stock: 5 },
    { id: emptyId, stock: 0 },
  ]);
});

test.each([
  { quantity: undefined },
  { quantity: null },
  { quantity: '1' },
  { quantity: 0 },
  { quantity: -1 },
  { quantity: 0.0001 },
  { quantity: 1.2345 },
  { quantity: 1_000_000.001 },
  { deliveryNote: 'A'.repeat(65) },
  { deliveryNote: 5 },
  { comment: 'A'.repeat(501) },
  { comment: 5 },
])('recording a Receipt with %j is invalid input', async (change) => {
  const response = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 1,
    ...change,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
  expect(await getStock(coffeeId)).toBe(0);
});

test('pieces and packs are counted in whole numbers, other Units also in thousandths', async () => {
  for (const unit of ['piece', 'pack']) {
    const id = await addProduct(unit, unit);
    for (const quantity of [0.5, 1.001]) {
      const response = await recordReceipt(api, tarasToken, id, { quantity });
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ error: { code: 'invalid_input' } });
    }
    expect(await getStock(id)).toBe(0);
    await recordReceipt(api, tarasToken, id, { quantity: 1_000_000 });
    expect(await getStock(id)).toBe(1_000_000);
  }
  for (const unit of ['kg', 'g', 'l', 'ml', 'm']) {
    const id = await addProduct(unit, unit);
    for (const quantity of [0.001, 999_999.999]) {
      const response = await recordReceipt(api, tarasToken, id, { quantity });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ quantity });
    }
    expect(await getStock(id)).toBe(1_000_000);
  }
});

test('a delivery note and a comment can be absent, empty or as long as their limits', async () => {
  for (const details of [
    {},
    { deliveryNote: '', comment: '' },
    { deliveryNote: '  ', comment: '  ' },
    { deliveryNote: null, comment: null },
  ]) {
    const response = await recordReceipt(api, tarasToken, coffeeId, {
      quantity: 1,
      ...details,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ deliveryNote: null, comment: null });
  }

  // Spaces around the text do not count.
  const response = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 1,
    deliveryNote: ` ${'A'.repeat(64)} `,
    comment: ` ${'B'.repeat(500)} `,
  });
  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({
    deliveryNote: 'A'.repeat(64),
    comment: 'B'.repeat(500),
  });
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'recording a Receipt for the unknown Product ID %s is not found',
  async (id) => {
    const response = await recordReceipt(api, tarasToken, id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'product_not_found', message: 'The Product is not found' },
    });
  },
);

test('a Worker without the Storekeeper Role cannot record a Receipt', async () => {
  const response = await recordReceipt(api, olenaToken, coffeeId, {
    quantity: 1,
  });

  expect(response.status).toBe(403);
  expect(response.body).toMatchObject({ error: { code: 'forbidden' } });
  expect(await getStock(coffeeId)).toBe(0);
});
