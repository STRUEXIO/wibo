# Contributing to WiBo

Use Node.js 24 and PostgreSQL 16. Work on a topic branch and use English for code comments and tests. Copy .env.example to .env, supply a dedicated local database and a strong setup key, then run npm ci and npm run dev. The web client listens on http://localhost:5173.

Run npm run build and npm test. For integration coverage set WIBO_TEST_DATABASE_URL to a disposable database with permission to create test databases. Install matching PostgreSQL 16 clients including pg_dump and psql. Run node --test --test-concurrency=4 tests/*.test.mjs and check skipped counts.

Include a regression test and update both language guides. For schema changes, update the schema version and upgrade tests. For editor changes, check collaboration in two sessions, keyboard access and reconnection. Use synthetic data. Do not attach real boards, credentials or customer information. Report vulnerabilities according to [SECURITY.md](SECURITY.md).

Only submit material you can license under AGPL-3.0-only. Document third-party terms and include attribution where required.
