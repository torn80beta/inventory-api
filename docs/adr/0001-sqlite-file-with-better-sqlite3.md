# Store data in a SQLite file through better-sqlite3

The API serves one small shop from one server, so we store data in a local SQLite file and access it with Drizzle through `better-sqlite3`. This avoids running a separate database server, and the driver's synchronous API keeps data access code simple.

## Considered Options

- **`@libsql/client`**: asynchronous, with a path to a remote Turso database. Rejected because we have no need for a remote database.

## Consequences

- Data access code is synchronous, and a slow query blocks the whole process. Moving to an asynchronous driver later means changing every caller.
- `better-sqlite3` is a native module, so it must support the Node version and platform we run on.
- The database runs in WAL mode. Recent writes may exist only in the `-wal` file, so copying just the `.db` file of a running server is not a safe backup.
