# SlugBook

I made SlugBook as a campus community feed. Sign in as a demo profile, join or create a group, write a post, save it for later, and leave a comment. Switch between All posts and Saved posts, or filter to one joined group. Try it on a phone-sized window and sign out at the end.

The default local profiles are **fern** and **wave**. Start with fern to see an authored sample post. Open a separate private browser window to try wave without replacing the first window’s session.

```sh
npm ci
npm run build
npm start
# Open http://127.0.0.1:4325
# In another terminal, same directory:
npm test
# Stop the app before the browser suite (it starts its own server on 4325):
npx playwright install chromium
npm run build
npm run test:browser
```

SlugBook is a React UI served with its Express API on one local origin. Group membership gates posts; authors control their own posts and comments. Likes and saves are idempotent. Data survives restarts in a JSON file written atomically by one server process. Demo sessions stay in memory, expire, and are revoked immediately on sign-out. Set BOOK_FILE to use a different data path.

This is a local demo: profiles are intentionally selectable without passwords. It has no deployment, multi-process storage, moderation, upload, or recovery system. My work on the original app focused on sign-out, its tests, and iterating on the API and schema. This standalone demo has its own implementation, example data, and tests.

[Demo API contract](API.md). The browser suite uses its own temporary database; it does not touch your demo data. For a compatible Chromium already installed, set `CHROMIUM_PATH` before running the browser suite.

## Optional PostgreSQL mode

JSON mode is the default and requires no database or credentials. To try the relational adapter, create a **dedicated empty database** named `slugbook_demo` on your local PostgreSQL server. Set `SLUGBOOK_DATABASE_URL` to its connection URL in your shell (don't put credentials in this repo), then run:

```sh
npm ci
npm run build
npm start
```

Startup creates the schema and inserts the synthetic demo seed once. Groups and memberships, posts, comments, and per-profile saves/likes are stored in separate tables with primary and foreign keys. Changes use parameterized SQL and roll back together on failure. For this small demo, one transaction-scoped advisory lock serializes app writes; a repeatable-read transaction gives each reader a coherent snapshot. Only changed rows are written, but reads currently reconstruct the small feed in memory. Direct database writers, large-feed performance, and production auth are outside the demo's scope.

For integration tests, create a **separate throwaway database** and set `SLUGBOOK_TEST_DATABASE_URL` to its connection URL. Run `npm run test:postgres`. The suite exercises simultaneous posts, role checks, actual foreign-key rollback, persisted reads after restart, and cascading deletes. This was verified with a real PostgreSQL 19.0 server on loopback. No PostgreSQL process is needed for `npm test` or the default browser suite.
