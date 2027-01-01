import request from 'supertest';
import { beforeEach, expect, test } from 'vitest';
import {
  createProduct,
  getProduct,
  getToken,
  listProducts,
  registerWorker,
  useTestApi,
} from '../testing/api.js';
import { createAdministrator } from '../workers/create-administrator.js';

const api = useTestApi();

const PASSWORD = 'correct horse 1';
const TARAS_PASSWORD = 'battery staple 2';
const coffee = { name: 'Coffee beans', sku: 'Cof-1/A_2.b', unit: 'kg' };
let olenaToken: string;
let tarasToken: string;

// Olena is only an Administrator and Taras is only a Storekeeper.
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
});

test('a created Product is returned with its SKU as entered and no Stock', async () => {
  const response = await createProduct(api, tarasToken, coffee);

  const product = {
    id: expect.any(Number) as number,
    name: 'Coffee beans',
    sku: 'Cof-1/A_2.b',
    unit: 'kg',
    active: true,
    stock: 0,
  };
  expect(response.status).toBe(201);
  expect(response.body).toEqual(product);
  const { id } = response.body as { id: number };
  const found = await getProduct(api, tarasToken, id);
  expect(found.status).toBe(200);
  expect(found.body).toEqual(response.body);
});

test('the list contains all Products in order of creation', async () => {
  expect((await listProducts(api, tarasToken)).body).toEqual([]);
  // Neither the SKUs nor the names are in alphabetical order.
  const created = [
    await createProduct(api, tarasToken, { ...coffee, sku: 'B' }),
    await createProduct(api, tarasToken, { ...coffee, name: 'Tea', sku: 'C' }),
    await createProduct(api, tarasToken, { ...coffee, sku: 'A' }),
  ];

  const response = await listProducts(api, tarasToken);

  expect(response.status).toBe(200);
  expect(response.body).toEqual(created.map(({ body }) => body as object));
  expect(response.body).toMatchObject([
    { name: 'Coffee beans', sku: 'B' },
    { name: 'Tea', sku: 'C' },
    { name: 'Coffee beans', sku: 'A' },
  ]);
});

test.each([
  { name: undefined },
  { name: '' },
  { name: '  ' },
  { name: 5 },
  { sku: undefined },
  { sku: '' },
  { sku: 'A'.repeat(65) },
  { sku: 'A 1' },
  { sku: ' A1' },
  { sku: 'A1\n' },
  { sku: 'КАВА' },
  { sku: 'A#1' },
  { sku: 5 },
  { unit: undefined },
  { unit: 'box' },
  { unit: 'KG' },
])('creating a Product with %j is invalid input', async (change) => {
  const response = await createProduct(api, tarasToken, {
    ...coffee,
    ...change,
  });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: { code: 'invalid_input', message: expect.any(String) as string },
  });
  expect((await listProducts(api, tarasToken)).body).toEqual([]);
});

test('a name is trimmed, and an SKU can have 1 to 64 characters', async () => {
  for (const sku of ['A', 'A'.repeat(64)]) {
    const response = await createProduct(api, tarasToken, {
      ...coffee,
      name: '  Кава в зернах ',
      sku,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ name: 'Кава в зернах', sku });
  }
});

test('a Product can be counted in any Unit', async () => {
  for (const unit of ['piece', 'kg', 'g', 'l', 'ml', 'm', 'pack']) {
    const response = await createProduct(api, tarasToken, {
      ...coffee,
      sku: unit,
      unit,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ unit });
  }
});

test('an SKU that is taken in any letter case is rejected', async () => {
  const created = await createProduct(api, tarasToken, coffee);

  for (const sku of ['Cof-1/A_2.b', 'cOF-1/a_2.B']) {
    const response = await createProduct(api, tarasToken, {
      name: 'Tea',
      sku,
      unit: 'pack',
    });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'sku_taken', message: 'The SKU is taken' },
    });
  }
  expect((await listProducts(api, tarasToken)).body).toEqual([created.body]);
});

test.each(['999', 'abc', '0x1', '1.5', '-1'])(
  'getting the unknown Product ID %s is not found',
  async (id) => {
    await createProduct(api, tarasToken, coffee);

    const response = await getProduct(api, tarasToken, id);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'product_not_found', message: 'The Product is not found' },
    });
  },
);

test('a Worker without the Storekeeper Role can view Products but not create them', async () => {
  const created = await createProduct(api, tarasToken, coffee);
  const { id } = created.body as { id: number };

  const response = await createProduct(api, olenaToken, {
    ...coffee,
    sku: 'A1',
  });

  expect(response.status).toBe(403);
  expect(response.body).toMatchObject({ error: { code: 'forbidden' } });
  const list = await listProducts(api, olenaToken);
  expect(list.status).toBe(200);
  expect(list.body).toEqual([created.body]);
  const found = await getProduct(api, olenaToken, id);
  expect(found.status).toBe(200);
  expect(found.body).toEqual(created.body);
});

test.each([
  ['get', '/products'],
  ['post', '/products'],
  ['get', '/products/1'],
  ['put', '/products/1'],
  ['post', '/products/1/deactivate'],
  ['post', '/products/1/activate'],
] as const)('%s %s requires a valid token', async (method, path) => {
  const response = await request(api.app)[method](path);

  expect(response.status).toBe(401);
  expect(response.body).toMatchObject({ error: { code: 'unauthenticated' } });
});
