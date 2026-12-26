# Inventory API

Inventory tracking API for a small shop, built with TypeScript, Express, Drizzle and SQLite.

The project is currently a skeleton: it has a database connection and a health check, but no tables or business endpoints yet.

## Getting started

Requires Node.js 22 (22.13 or later) or 24.

```sh
npm install
npm run dev
```

Check that the server is running:

```sh
curl http://localhost:3000/health
# {"status":"ok"}
```

`/health` reports only that the server responds. It does not check the database.

## Configuration

Settings come from environment variables. To override the defaults locally, copy `.env.example` to `.env`.

| Variable        | Default               | Description                                                   |
| --------------- | --------------------- | ------------------------------------------------------------- |
| `PORT`          | `3000`                | Port the HTTP server listens on                               |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file; created on startup if it does not exist |

The server exits with an error if a value is invalid or the database cannot be opened.

## Commands

| Command               | Description                                             |
| --------------------- | ------------------------------------------------------- |
| `npm run dev`         | Run the server and restart it on changes                |
| `npm run build`       | Compile to `dist/`                                      |
| `npm start`           | Run the compiled server                                 |
| `npm test`            | Run the tests                                           |
| `npm run typecheck`   | Check types                                             |
| `npm run lint`        | Check code with ESLint and formatting with Prettier     |
| `npm run format`      | Format files with Prettier                              |
| `npm run db:generate` | Generate a migration from the tables in the schema file |

## Notes

TypeScript stays on 6.0 until `typescript-eslint` supports version 7.

Decisions that are costly to change are recorded in [docs/adr](docs/adr).
