import { beforeEach, expect, test } from 'vitest';
import {
  activateProduct,
  changeProductDetails,
  createProduct,
  deactivateProduct,
  getMovements,
  getProduct,
  getToken,
  listProducts,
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
const coffee = { name: 'Coffee beans', sku: 'Cof-1', unit: 'kg' };
let olenaToken: string;
let tarasToken: string;
let coffeeId: number;

// Olena is only an Administrator and Taras is only a Storekeeper. Coffee has no
// Movements.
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
  tarasToken = await getToken(api, 'Taras', TARAS_PASSWORD);
  coffeeId = await addProduct(coffee);
});

async function addProduct(details: object): Promise<number> {
  const response = await createProduct(api, tarasToken, details);
  expect(response.status).toBe(201);
  return (response.body as { id: number }).id;
}

async function readProduct(id: number): Promise<object> {
  return (await getProduct(api, tarasToken, id)).body as object;
}

test('changed details replace the old ones of that Product only', async () => {
  const teaId = await addProduct({ name: 'Tea', sku: 'TEA-1', unit: 'pack' });
  const tea = await readProduct(teaId);

  const response = await changeProductDetails(api, tarasToken, coffeeId, {
    name: '  Ground coffee ',
    sku: 'Cof-2',
    unit: 'g',
  });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    id: coffeeId,
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'g',
    active: true,
    stock: 0,
  });
  expect(await readProduct(coffeeId)).toEqual(response.body);
  expect(await readProduct(teaId)).toEqual(tea);
});

test('an SKU of another Product is rejected in any letter case', async () => {
  const teaId = await addProduct({ name: 'Tea', sku: 'TEA-1', unit: 'pack' });
  const before = [await readProduct(coffeeId), await readProduct(teaId)];

  for (const sku of ['TEA-1', 'tea-1']) {
    const response = await changeProductDetails(api, tarasToken, coffeeId, {
      name: 'Ground coffee',
      sku,
      unit: 'g',
    });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'sku_taken', message: 'The SKU is taken' },
    });
  }
  expect([await readProduct(coffeeId), await readProduct(teaId)]).toEqual(
    before,
  );
});

test('a Product can keep its own SKU or change only its letter case', async () => {
  for (const sku of ['Cof-1', 'cOF-1']) {
    const response = await changeProductDetails(api, tarasToken, coffeeId, {
      ...coffee,
      name: 'Ground coffee',
      sku,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ name: 'Ground coffee', sku });
  }
});

test('the Unit is locked once the Product has Movements, even without Stock', async () => {
  await recordReceipt(api, tarasToken, coffeeId, { quantity: 2 });
  await recordIssue(api, tarasToken, coffeeId, { quantity: 2, reason: 'sale' });
  const before = await readProduct(coffeeId);

  const rejected = await changeProductDetails(api, tarasToken, coffeeId, {
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'g',
  });
  expect(rejected.status).toBe(409);
  expect(rejected.body).toEqual({
    error: { code: 'unit_locked', message: expect.any(String) as string },
  });
  expect(await readProduct(coffeeId)).toEqual(before);

  const changed = await changeProductDetails(api, tarasToken, coffeeId, {
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'kg',
  });
  expect(changed.status).toBe(200);
  expect(changed.body).toMatchObject({ name: 'Ground coffee', sku: 'Cof-2' });
});

test('the Unit stays locked after the only Movement is reversed', async () => {
  const receipt = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 2,
  });
  const { id } = receipt.body as { id: number };
  expect((await reverseMovement(api, tarasToken, id)).status).toBe(201);

  const response = await changeProductDetails(api, tarasToken, coffeeId, {
    ...coffee,
    unit: 'g',
  });

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code: 'unit_locked' } });
  expect(await readProduct(coffeeId)).toMatchObject({ unit: 'kg', stock: 0 });
});

test('a deactivated Product stays in the list until and after it is activated again', async () => {
  const teaId = await addProduct({ name: 'Tea', sku: 'TEA-1', unit: 'pack' });
  const product = await readProduct(coffeeId);
  const tea = await readProduct(teaId);

  // Repeating either request changes nothing.
  for (const [request, active] of [
    [activateProduct, true],
    [deactivateProduct, false],
    [deactivateProduct, false],
    [activateProduct, true],
  ] as const) {
    const response = await request(api, tarasToken, coffeeId);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...product, active });
    const list = await listProducts(api, tarasToken);
    expect(list.body).toEqual([{ ...product, active }, tea]);
  }
});

test('a Product can be deactivated only without Stock', async () => {
  await recordReceipt(api, tarasToken, coffeeId, { quantity: 0.002 });
  await recordIssue(api, tarasToken, coffeeId, {
    quantity: 0.001,
    reason: 'sale',
  });
  const before = await readProduct(coffeeId);

  const rejected = await deactivateProduct(api, tarasToken, coffeeId);
  expect(rejected.status).toBe(409);
  expect(rejected.body).toEqual({
    error: { code: 'product_has_stock', message: expect.any(String) as string },
  });
  expect(await readProduct(coffeeId)).toEqual(before);

  await recordIssue(api, tarasToken, coffeeId, {
    quantity: 0.001,
    reason: 'sale',
  });
  const deactivated = await deactivateProduct(api, tarasToken, coffeeId);
  expect(deactivated.status).toBe(200);
  expect(deactivated.body).toMatchObject({ active: false, stock: 0 });
});

test('a deactivated Product keeps its history but gets no new Movements until it is activated', async () => {
  await recordReceipt(api, tarasToken, coffeeId, { quantity: 2 });
  await recordIssue(api, tarasToken, coffeeId, { quantity: 2, reason: 'sale' });
  const history = await getMovements(api, tarasToken, coffeeId);
  expect(history.body).toMatchObject({
    movements: [{ kind: 'issue' }, { kind: 'receipt' }],
  });
  await deactivateProduct(api, tarasToken, coffeeId);

  for (const response of [
    await recordReceipt(api, tarasToken, coffeeId, { quantity: 1 }),
    await recordIssue(api, tarasToken, coffeeId, {
      quantity: 1,
      reason: 'sale',
    }),
  ]) {
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'product_deactivated',
        message: expect.any(String) as string,
      },
    });
  }
  const unchanged = await getMovements(api, tarasToken, coffeeId);
  expect(unchanged.status).toBe(200);
  expect(unchanged.body).toEqual(history.body);

  await activateProduct(api, tarasToken, coffeeId);
  const receipt = await recordReceipt(api, tarasToken, coffeeId, {
    quantity: 1,
  });
  expect(receipt.status).toBe(201);
  const issue = await recordIssue(api, tarasToken, coffeeId, {
    quantity: 1,
    reason: 'sale',
  });
  expect(issue.status).toBe(201);
});

test('a deactivated Product keeps its SKU, and its details can still be changed', async () => {
  const teaId = await addProduct({ name: 'Tea', sku: 'TEA-1', unit: 'pack' });
  await deactivateProduct(api, tarasToken, coffeeId);

  const taken = await changeProductDetails(api, tarasToken, teaId, {
    name: 'Tea',
    sku: 'COF-1',
    unit: 'pack',
  });
  expect(taken.status).toBe(409);
  expect(taken.body).toMatchObject({ error: { code: 'sku_taken' } });

  const changed = await changeProductDetails(api, tarasToken, coffeeId, {
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'g',
  });
  expect(changed.status).toBe(200);
  expect(changed.body).toEqual({
    id: coffeeId,
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'g',
    active: false,
    stock: 0,
  });
});

test.each([
  { name: undefined },
  { name: '  ' },
  { sku: undefined },
  { sku: 'A 1' },
  { sku: 'A'.repeat(65) },
  { unit: undefined },
  { unit: 'box' },
])('changing a Product with %j is invalid input', async (change) => {
  const before = await readProduct(coffeeId);

  const response = await changeProductDetails(api, tarasToken, coffeeId, {
    name: 'Ground coffee',
    sku: 'Cof-2',
    unit: 'g',
    ...change,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
  expect(await readProduct(coffeeId)).toEqual(before);
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'the unknown Product ID %s cannot be changed, deactivated or activated',
  async (id) => {
    for (const response of [
      await changeProductDetails(api, tarasToken, id, coffee),
      await deactivateProduct(api, tarasToken, id),
      await activateProduct(api, tarasToken, id),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: {
          code: 'product_not_found',
          message: 'The Product is not found',
        },
      });
    }
  },
);

test('a Worker without the Storekeeper Role cannot change, deactivate or activate a Product', async () => {
  const teaId = await addProduct({ name: 'Tea', sku: 'TEA-1', unit: 'pack' });
  await deactivateProduct(api, tarasToken, teaId);
  const before = [await readProduct(coffeeId), await readProduct(teaId)];

  for (const response of [
    await changeProductDetails(api, olenaToken, coffeeId, {
      ...coffee,
      name: 'Tea',
    }),
    await deactivateProduct(api, olenaToken, coffeeId),
    await activateProduct(api, olenaToken, teaId),
  ]) {
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: 'forbidden' } });
  }
  expect([await readProduct(coffeeId), await readProduct(teaId)]).toEqual(
    before,
  );
});
