# Tests

Cross-service integration, safety/reliability, and end-to-end test suites:

- `integration/`: Live PostgreSQL + `pgvector` and Redis integration tests (`npm run test:integration` with `DATABASE_URL` and `REDIS_URL`)
- `reliability/`: Safety, fault-tolerance, quota, and reliability tests (`npm run test:reliability`)
- `e2e/`: Playwright end-to-end user journey tests (`npm run test:e2e`)
