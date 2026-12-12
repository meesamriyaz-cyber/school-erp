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


## Populate existing test tenants for the Principal dashboard

Use this separate, additive seeder when existing test tenants already have an active academic year, classes, subjects, and active enrollments. It does not create replacement school tenants.

Preview the eligible tenants and prerequisites first:

```powershell
$env:NODE_ENV = "test"
pnpm --filter @school-erp/api demo:seed:analytics -- --dry-run
```

Populate all eligible non-automated test tenants:

```powershell
pnpm --filter @school-erp/api demo:seed:analytics
```

Or target one tenant by its exact slug:

```powershell
pnpm --filter @school-erp/api demo:seed:analytics -- --tenant=YOUR_TEST_TENANT_SLUG --dry-run
pnpm --filter @school-erp/api demo:seed:analytics -- --tenant=YOUR_TEST_TENANT_SLUG
```

The seeder adds five clearly labelled synthetic admissions, fills only missing weekday attendance records in the last 30 days, creates two published analytics examinations with marks for active enrollments, and creates demo fee structures, invoices, and matching posted payments. It uses the tenant's active academic year and an existing active administrator/principal account. Tenants without the required academic year, classes, subjects, active enrollments, or staff account are reported as skipped; run the existing `demo:seed:jammu-kashmir` population command first where appropriate.

The seeder is additive and repeatable: a completed tenant run is skipped on subsequent runs. It never overwrites existing attendance, marks, invoices, or payments. All created document IDs are registered separately from the other demo seeders.

To remove only the records created by this analytics seeder:

```powershell
pnpm --filter @school-erp/api demo:seed:analytics -- --clean
```

The same safety requirements apply: `NODE_ENV=test`, `MONGO_TEST_URI`, a database name containing `test`, and a localhost or MongoDB Atlas host. Automated API and certificate test fixtures are excluded.
