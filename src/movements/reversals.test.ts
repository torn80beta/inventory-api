import { beforeEach, expect, test } from 'vitest';
import {
  createProduct,
  deactivateProduct,
  getMovements,
  getProduct,
  getToken,
  recordIssue,
  recordReceipt,
  registerWorker,
  reverseMovement,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const TARAS_PASSWORD = 'battery staple 2';
const IRYNA_PASSWORD = 'paper clip 3';
let olenaToken: string;
let tarasToken: string;
let irynaToken: string;
let irynaId: number;
let coffeeId: number;
let receipt: RecordedMovement;

interface RecordedMovement {
  id: number;
  stockAfter: number;
}

// Olena is only an Administrator; Taras and Iryna are only Storekeepers. The
// shop has 10 kg of coffee, all from one Receipt recorded by Taras.
beforeEach(async () => {
  await createAdministrator(api.db, {
    username: 'Olena',
    displayName: 'Olena Kovalenko',
    password: PASSWORD,
  });
  olenaToken = await getToken(api, 'Olena', PASSWORD);
  await registerWorker(api, olenaToken, {
    username: 'Taras',
    displayName: 'Taras Melnyk',
    password: TARAS_PASSWORD,
    roles: ['storekeeper'],
  });
  const iryna = await registerWorker(api, olenaToken, {
    username: 'Iryna',
    displayName: 'Iryna Bondar',
    password: IRYNA_PASSWORD,
    roles: ['storekeeper'],
  });
  irynaId = (iryna.body as { id: number }).id;
  tarasToken = await getToken(api, 'Taras', TARAS_PASSWORD);
  irynaToken = await getToken(api, 'Iryna', IRYNA_PASSWORD);
  const coffee = await createProduct(api, tarasToken, {
    name: 'Coffee beans',
    sku: 'COF-1',
    unit: 'kg',
  });
  coffeeId = (coffee.body as { id: number }).id;
  receipt = await receive(10);
});

async function receive(quantity: number): Promise<RecordedMovement> {
  const response = await recordReceipt(api, tarasToken, coffeeId, {
    quantity,
    deliveryNote: 'DN-1',
  });
  expect(response.status).toBe(201);
  return response.body as RecordedMovement;
}

async function issue(quantity: number): Promise<RecordedMovement> {
  const response = await recordIssue(api, tarasToken, coffeeId, {
    quantity,
    reason: 'sale',
  });
  expect(response.status).toBe(201);
  return response.body as RecordedMovement;
}

async function reverse(id: number): Promise<RecordedMovement> {
  const response = await reverseMovement(api, tarasToken, id);
  expect(response.status).toBe(201);
  return response.body as RecordedMovement;
}

async function getStock(): Promise<number> {
  const response = await getProduct(api, tarasToken, coffeeId);
  return (response.body as { stock: number }).stock;
}

async function getHistory(query: object = {}): Promise<object[]> {
  const response = await getMovements(api, tarasToken, coffeeId, query);
  return (response.body as { movements: object[] }).movements;
}

test('a Reversal of a Receipt lowers the Stock and is returned with its own author and time', async () => {
  const before = Date.now();
  const response = await reverseMovement(api, irynaToken, receipt.id);
  const after = Date.now();

  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number) as number,
    productId: coffeeId,
    kind: 'reversal',
    quantity: 10,
    recordedAt: expect.any(String) as string,
    recordedBy: { id: irynaId, displayName: 'Iryna Bondar' },
    stockAfter: 0,
    reverses: receipt.id,
  });
  const { recordedAt } = response.body as { recordedAt: string };
  const time = new Date(recordedAt);
  expect(time.toISOString()).toBe(recordedAt);
  expect(time.getTime()).toBeGreaterThanOrEqual(before);
  expect(time.getTime()).toBeLessThanOrEqual(after);
  expect(await getStock()).toBe(0);
});

test('a Reversal of an Issue raises the Stock by its quantity', async () => {
  const sale = await issue(2.5);

  const response = await reverseMovement(api, tarasToken, sale.id);

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({
    kind: 'reversal',
    quantity: 2.5,
    stockAfter: 10,
    reverses: sale.id,
  });
  expect(await getStock()).toBe(10);
});

test('the history connects Reversals with the Movements they reverse, which do not change otherwise', async () => {
  const second = await receive(0.2);
  const sale = await issue(4);
  const saleReversal = await reverse(sale.id);
  const receiptReversal = await reverse(second.id);
  const last = await issue(1);

  expect(await getHistory()).toEqual([
    last,
    receiptReversal,
    saleReversal,
    { ...sale, reversedBy: saleReversal.id },
    { ...second, reversedBy: receiptReversal.id },
    receipt,
  ]);
  expect(
    [receipt, second, sale, saleReversal, receiptReversal, last].map(
      ({ stockAfter }) => stockAfter,
    ),
  ).toEqual([10, 10.2, 6.2, 10.2, 10, 9]);
  expect(await getStock()).toBe(9);

  // The Reversals are on an earlier page than what they reverse.
  expect(await getHistory({ before: saleReversal.id })).toEqual([
    { ...sale, reversedBy: saleReversal.id },
    { ...second, reversedBy: receiptReversal.id },
    receipt,
  ]);
});

/** Expects the Reversal to be rejected without changing the Stock or history. */
async function expectRejected(
  id: number | string,
  status: number,
  code: string,
  token = tarasToken,
): Promise<void> {
  const stock = await getStock();
  const history = await getHistory();

  const response = await reverseMovement(api, token, id);

  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    error: { code, message: expect.any(String) as string },
  });
  expect(await getStock()).toBe(stock);
  expect(await getHistory()).toEqual(history);
}

test('a Movement cannot be reversed twice', async () => {
  const sale = await issue(2);
  await reverse(sale.id);
  await expectRejected(sale.id, 409, 'movement_already_reversed');

  // The Stock would also be too small for a second Reversal of the Receipt.
  await reverse(receipt.id);
  await expectRejected(receipt.id, 409, 'movement_already_reversed');
});

test('of simultaneous Reversals of one Movement, only one is recorded', async () => {
  const sale = await issue(2);

  const responses = await Promise.all(
    Array.from({ length: 5 }, () => reverseMovement(api, tarasToken, sale.id)),
  );

  expect(responses.map(({ status }) => status).sort()).toEqual([
    201, 409, 409, 409, 409,
  ]);
  expect(await getStock()).toBe(10);
  expect(await getHistory()).toHaveLength(3);
});

test('a Reversal cannot be reversed', async () => {
  const sale = await issue(2);
  const reversal = await reverse(sale.id);

  await expectRejected(reversal.id, 409, 'reversal_not_reversible');
});

test('a Receipt can be reversed only while the Stock covers its whole quantity', async () => {
  const sale = await issue(0.001);
  await expectRejected(receipt.id, 409, 'insufficient_stock');

  // Exactly all of the Stock is enough.
  await reverse(sale.id);
  expect(await reverse(receipt.id)).toMatchObject({ stockAfter: 0 });
});

test('Movements of a deactivated Product cannot be reversed', async () => {
  const sale = await issue(10);
  expect((await deactivateProduct(api, tarasToken, coffeeId)).status).toBe(200);

  await expectRejected(sale.id, 409, 'product_deactivated');
  await expectRejected(receipt.id, 409, 'product_deactivated');
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'reversing the unknown Movement ID %s is not found',
  async (id) => {
    await expectRejected(id, 404, 'movement_not_found');
  },
);

test('a Worker without the Storekeeper Role cannot reverse a Movement', async () => {
  await expectRejected(receipt.id, 403, 'forbidden', olenaToken);
});
