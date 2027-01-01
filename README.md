# Inventory API

Inventory tracking API for a small shop, built with TypeScript, Express, Drizzle and SQLite.

Workers can log in, log out and change their own password. Administrators register and list Workers, replace their Roles, reset their passwords, and deactivate or reactivate them; the first Administrator is created with a command. Storekeepers create Products, change their details, deactivate or reactivate them, and record Receipts and Issues of goods. Every Worker can view the Products with their Stock and the history of their Movements. Reversals cannot be recorded yet.

## Getting started

Requires Node.js 22 (22.13 or later) or 24.

```sh
npm install
cp .env.example .env
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Set `JWT_SECRET` in `.env` to the generated value, then create the first Administrator and start the server:

```sh
npm run admin:create
npm run dev
```

Check that the server is running:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

`/health` reports only that the server responds. It does not check the database.

Log in and use the token to see your own details:

```sh
curl http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"olena","password":"your password"}'
# {"token":"...","expiresAt":"...","worker":{...}}

curl http://localhost:3000/auth/me -H 'Authorization: Bearer <token>'
```

## Creating an Administrator

`npm run admin:create` asks for a username, display name and password, and creates a Worker with the Administrator Role. The password is not displayed.

- A username is 3 to 32 Latin letters, digits, dots, hyphens or underscores. Letter case does not matter when logging in, and two usernames cannot differ only by case.
- A password is 8 to 128 characters with at least one Latin letter and one digit.

The command also works when an Administrator already exists, and it does not need `JWT_SECRET`. To run the compiled version, which does not need development dependencies, use `node --env-file-if-exists=.env dist/create-administrator.js` after `npm run build`.

### Recovering access

If the only Administrator forgets their password, nobody can reset it through the API. To recover access on the server:

1. Run `npm run admin:create` and create another Administrator with a new username.
2. Log in as the new Administrator and find the ID of the locked-out one with `GET /workers`.
3. Set a new password for them with `PUT /workers/:id/password`.
4. If the new Administrator is no longer needed, deactivate them with `POST /workers/:id/deactivate`.

## API

| Endpoint                        | Access        | Description                                                                                                |
| ------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /health`                   | Public        | Reports that the server responds                                                                           |
| `POST /auth/login`              | Public        | Takes `username` and `password`; returns a token, its expiry and the Worker                                |
| `GET /auth/me`                  | Authenticated | Returns the current Worker                                                                                 |
| `POST /auth/logout`             | Authenticated | Ends the current session; the Worker's other sessions keep working                                         |
| `PUT /auth/password`            | Authenticated | Takes `currentPassword` and `newPassword`; changes the Worker's own password and ends their other sessions |
| `POST /workers`                 | Administrator | Takes `username`, `displayName`, `password` and `roles`; registers a Worker and returns them               |
| `GET /workers`                  | Administrator | Returns all Workers, including deactivated ones                                                            |
| `GET /workers/:id`              | Administrator | Returns one Worker, also if they are deactivated                                                           |
| `PUT /workers/:id/roles`        | Administrator | Takes `roles`; replaces the Worker's Roles and returns the Worker                                          |
| `PUT /workers/:id/password`     | Administrator | Takes `password`; resets the Worker's password and ends all their sessions                                 |
| `POST /workers/:id/deactivate`  | Administrator | Prevents login, ends all the Worker's sessions and returns the Worker                                      |
| `POST /workers/:id/activate`    | Administrator | Lets a deactivated Worker log in again and returns the Worker                                              |
| `POST /products`                | Storekeeper   | Takes `name`, `sku` and `unit`; creates a Product and returns it                                           |
| `GET /products`                 | Authenticated | Returns all Products with their Stock, including deactivated ones, in order of creation                    |
| `GET /products/:id`             | Authenticated | Returns one Product with its Stock, also if it is deactivated                                              |
| `PUT /products/:id`             | Storekeeper   | Takes `name`, `sku` and `unit`, all required; replaces the Product's details and returns it                |
| `POST /products/:id/deactivate` | Storekeeper   | Prevents new Movements of the Product and returns it                                                       |
| `POST /products/:id/activate`   | Storekeeper   | Lets Movements of a deactivated Product be recorded again and returns it                                   |
| `POST /products/:id/receipts`   | Storekeeper   | Takes `quantity` and optional `deliveryNote` and `comment`; records a Receipt and returns the Movement     |
| `POST /products/:id/issues`     | Storekeeper   | Takes `quantity`, `reason` and optional `comment`; records an Issue and returns the Movement               |
| `GET /products/:id/movements`   | Authenticated | Returns a page of the Product's history; takes optional `limit` and `before` in the query                  |

Send the token as `Authorization: Bearer <token>`. It is valid for 24 hours after login, unless its session ends earlier. Without a valid token, every path that is not public returns `401`, including unknown ones.

After 5 consecutive failed logins for a username, logins for it return `429` for 15 minutes, even with the correct password. A successful login resets the counter. Letter case does not matter, and usernames that do not exist are blocked in the same way. Existing sessions keep working. Counters are kept in memory, so restarting the server clears them.

Role changes apply from the Worker's next request, without a new login. A deactivated Worker cannot log in, but stays in the list and keeps their username. Reactivating them does not restore their old sessions. A password reset does not lift a block after failed logins.

The shop always keeps at least one active Administrator: deactivating the last one, or removing that Role from them, returns `409` and changes nothing. An unknown Worker ID returns `404`.

Usernames and passwords follow the same rules as in [Creating an Administrator](#creating-an-administrator).

Errors have the form `{ "error": { "code": "...", "message": "..." } }`. Codes are stable; messages are in English and can change.

Passwords and tokens are sent as plain text, so use HTTPS on any network you do not trust.

### Roles

Every Worker has at least one Role and can have several. `roles` is a list of these values:

| Role            | Allows                                           |
| --------------- | ------------------------------------------------ |
| `administrator` | Registering Workers and managing their access    |
| `storekeeper`   | Managing Products, recording Receipts and Issues |

Each Role grants only its own permissions, so an Administrator who also handles stock needs both. An endpoint whose access is a Role returns `403` to Workers without it.

### Products

A Product is returned with `id`, `name`, `sku`, `unit`, `active` and `stock`.

- `name` must not be empty. Spaces around it are removed, and several Products can have the same name.
- `sku` is 1 to 64 Latin letters, digits, dots, hyphens, underscores or slashes. It keeps the letter case it was entered in, but two SKUs cannot differ only by case: one taken by another Product, even a deactivated one, returns `409`.
- `unit` is one of `piece`, `kg`, `g`, `l`, `ml`, `m` and `pack`. It can change only while the Product has no Movements; after that, a different Unit returns `409`.
- `stock` is the result of all Movements of the Product.

Products are never deleted. A Product the shop no longer keeps can be deactivated, but only without Stock; otherwise it returns `409`. A deactivated Product stays in the list with `active: false`, its history stays available, and its details can still be changed, but recording a Receipt or an Issue for it returns `409` until it is activated. Deactivating or activating a Product again changes nothing.

An unknown Product ID returns `404`, and a rejected request changes nothing.

### Movements

A Movement is a recorded change in the Stock of one Product. Movements are never changed or deleted. So far, there are two kinds: a Receipt brings goods into the shop, and an Issue takes them out.

A Movement is returned with `id`, `productId`, `kind` (`receipt` or `issue`), `quantity`, `recordedAt`, `recordedBy` (`id` and `displayName` of the Worker), `stockAfter`, `comment` and `reversedBy`. A Receipt also has `deliveryNote`, and an Issue has `reason`. Absent values are `null`, and `reversedBy` is always `null` for now.

- `quantity` is a number greater than zero and at most 1,000,000. `piece` and `pack` take whole numbers only; other Units take up to 3 decimal places. Anything else returns `400` and is not rounded.
- `deliveryNote` is up to 64 characters and `comment` is up to 500. Spaces around them are removed, and an empty value counts as absent.
- `reason` is required for an Issue and is one of `sale`, `damage`, `loss` and `other`. An Issue can have a `comment` only with the Reason `other`; with any other Reason it returns `400`.
- Stock never becomes negative. An Issue can take all of the Stock, but a larger one returns `409` and changes nothing, also when several are sent at once.
- The server sets the time of recording, and the author is the Worker making the request.
- `stockAfter` is the Stock of the Product right after the Movement.

The history is returned as `movements`, from newest to oldest, and `nextBefore`. A page has up to `limit` Movements: 1 to 200, 50 by default. To get the next page, send `nextBefore` as `before`; it is `null` on the last page. Movements recorded in the meantime do not cause repeated or skipped entries.

## Configuration

Settings come from environment variables. For local development, put them in `.env`; `.env.example` is a starting point.

| Variable        | Default               | Description                                                                     |
| --------------- | --------------------- | ------------------------------------------------------------------------------- |
| `PORT`          | `3000`                | Port the HTTP server listens on                                                 |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file; created on startup if it does not exist                   |
| `JWT_SECRET`    | none, required        | Secret that signs tokens, at least 32 characters; changing it logs everyone out |

The server exits with an error if a value is invalid or missing, or if the database cannot be opened or migrated. Migrations in `drizzle/` are applied automatically on startup.

## Commands

| Command                | Description                                             |
| ---------------------- | ------------------------------------------------------- |
| `npm run dev`          | Run the server and restart it on changes                |
| `npm run build`        | Compile to `dist/`                                      |
| `npm start`            | Run the compiled server                                 |
| `npm run admin:create` | Create an Administrator                                 |
| `npm test`             | Run the tests                                           |
| `npm run typecheck`    | Check types                                             |
| `npm run lint`         | Check code with ESLint and formatting with Prettier     |
| `npm run format`       | Format files with Prettier                              |
| `npm run db:generate`  | Generate a migration from the tables in the schema file |

## Notes

TypeScript stays on 6.0 until `typescript-eslint` supports version 7.

Decisions that are costly to change are recorded in [docs/adr](docs/adr).
