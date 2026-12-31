# Authenticate with JWTs backed by server-side sessions

Workers authenticate with a JWT sent as `Authorization: Bearer`. The token carries a session ID, and every request checks that the session still exists in the database, so logging out or deactivating a Worker takes effect immediately. We chose JWT because this is a learning project and we want to practise working with it, not because the API needs self-contained tokens.

## Considered Options

- **Opaque random token, stored as a hash**: simpler, gives the same guarantees and needs no signing secret. Rejected only because it would not serve the learning goal.
- **JWT without server-side state**: avoids a database lookup on each request. Rejected because a token would stay valid for up to 24 hours after logout or deactivation.
- **JWT with a list of revoked tokens**: also needs a lookup on each request, and ending all of a Worker's sessions requires knowing every token issued to them.

## Consequences

- A valid signature alone does not authenticate a request. Removing the session lookup as an optimisation would break logout.
- The server needs a signing secret, and changing it ends every session.
