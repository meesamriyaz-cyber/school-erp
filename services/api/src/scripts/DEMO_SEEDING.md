# Demo school data seeding

This script creates synthetic multi-tenant school data for local development or the dedicated MongoDB Atlas test database. It must never be used against production.

## Required environment

Set `NODE_ENV=test` before running the command. The API environment loader then selects `MONGO_TEST_URI` only. The selected database name must contain `test`, and the host must be localhost, loopback, or a MongoDB Atlas `mongodb.net` host.

The API `.env` file must contain the existing required test configuration, including `MONGO_TEST_URI`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET`.

PowerShell:

```powershell
$env:NODE_ENV = "test"
```

## Preview before writing

```powershell
pnpm --filter @school-erp/api demo:seed -- --dry-run
```

The preview reports the selected host/database and school profiles. It does not connect to MongoDB or write data.

## Create demo schools

```powershell
# One school of each size
pnpm --filter @school-erp/api demo:seed

# Or one profile only
pnpm --filter @school-erp/api demo:seed -- --profile=small
pnpm --filter @school-erp/api demo:seed -- --profile=medium
pnpm --filter @school-erp/api demo:seed -- --profile=large
```

The profiles create 150, 700, and 1,800 students respectively, with staff, student accounts, guardian accounts, multiple guardian relationships, active and inactive students, academic years and terms, classes and sections, subjects, teacher assignments, timetables, attendance, homework and submissions, grading, examinations and marks, fee structures/invoices/payments, school announcements, broadcasts, class/staff groups, memberships, and sample messages.

All demo accounts use the test-only password `DemoSchool!2026`. The seeder prints each school's administrator login email. Do not reuse these credentials outside the isolated test database.

## Cleanup and regeneration

```powershell
pnpm --filter @school-erp/api demo:seed:clean
```

Cleanup deletes only tenant IDs registered by this seeder in the `demo_seed_runs` collection. It does not drop the database, wipe collections, or delete shared subscription plans or unrelated school records. Run cleanup before regenerating an existing profile.

## Safety and repeatability

- Requires `NODE_ENV=test`; refuses development and production.
- Reads the database URI selected by the API environment configuration (`MONGO_TEST_URI` in test mode).
- Requires a database name containing `test` and an approved local/Atlas host.
- Uses reserved `demo-school-erp-*` tenant slugs.
- Stores a per-profile registry entry before creating records, so interrupted runs can be safely cleaned.
- Refuses to retry an incomplete profile until cleanup has been performed.
- Re-running a completed profile does not duplicate it.
