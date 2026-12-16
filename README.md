# SlugBook

SlugBook started as a campus feed. The idea was simple: join a group, see what people are posting, and save what you want to come back to. This standalone demo runs without a database setup or real account.

## Original demo

![Original SlugBook interface: opening the comments under a group post](docs/slugbook-original-demo.gif)

A five-second clip from the original SlugBook demo. It shows a group post and its comments. The standalone version below has a different interface and uses its own demo data.

## Try it

Use Node 24 or newer. From this repo:

~~~sh
npm ci
npm run build
npm start
~~~

Open http://127.0.0.1:4325, pick **fern**, save a post, and switch to **Saved**. Refresh; the post is still there. For a second profile, open a separate private browser window and pick **wave**.

## What I worked on

On the original app, I worked on sign-out, its tests, and the API and schema. This version is a React UI and Express API with its own sample data. It checks group membership before posting and revokes demo sessions on sign-out. By default one process saves data to a local JSON file. The demo profiles don't use passwords, so this isn't production auth.

## Test it

~~~sh
npm test
npx playwright install chromium
npm run build
npm run test:browser
~~~

Stop the demo server before the browser tests. They start their own server on port 4325 using a temporary JSON file, even if you configured PostgreSQL in your shell. The browser tests cover mobile posting and sign-out, desktop keyboard navigation and reload, and recovery from a failed feed request. Set CHROMIUM_PATH if you're using a compatible local Chromium. See the [API contract](API.md).

## Optional PostgreSQL mode

JSON mode is the default and requires no database or credentials. To try the relational adapter, create a **dedicated empty database** named `slugbook_demo` on your local PostgreSQL server. Set `SLUGBOOK_DATABASE_URL` to its connection URL in your shell (don't put credentials in this repo), then run:

```sh
npm ci
npm run build
npm start
```

Startup creates the schema and inserts the synthetic demo seed once. Groups and memberships, posts, comments, and per-profile saves/likes are stored in separate tables with primary and foreign keys. Changes use parameterized SQL and roll back together on failure. For this small demo, one transaction-scoped advisory lock serializes app writes; a repeatable-read transaction gives each reader a coherent snapshot. Only changed rows are written, but reads currently reconstruct the small feed in memory. Direct database writers, large-feed performance, and production auth are outside the demo's scope.

For integration tests, create a **separate throwaway database** and set `SLUGBOOK_TEST_DATABASE_URL` to its connection URL. Run `npm run test:postgres`. The suite exercises simultaneous posts, role checks, actual foreign-key rollback, persisted reads after restart, and cascading deletes. This was verified with a real PostgreSQL 19.0 server on loopback. No PostgreSQL process is needed for `npm test` or the default browser suite.
