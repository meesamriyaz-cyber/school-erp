# School bootstrap

The example configuration in this directory is safe to commit: it contains no credentials.

Run the command from `services/api` after starting the API and obtaining a valid Platform Admin access token:

```bash
pnpm school:bootstrap -- --config=config/schools/example.json
```

Provide these values through your local shell environment (never commit them):

- `SCHOOL_BOOTSTRAP_API_URL`: API origin, such as `http://localhost:5000` (HTTP is accepted only for localhost).
- `SCHOOL_BOOTSTRAP_PLATFORM_TOKEN`: short-lived Platform Admin bearer access token.
- `SCHOOL_BOOTSTRAP_ORIGIN`: exact trusted frontend origin configured as the API `WEB_URL` (for local development, commonly `http://localhost:5173`).
- `SCHOOL_BOOTSTRAP_ADMIN_FIRST_NAME`
- `SCHOOL_BOOTSTRAP_ADMIN_LAST_NAME` (optional)
- `SCHOOL_BOOTSTRAP_ADMIN_EMAIL`
- `SCHOOL_BOOTSTRAP_ADMIN_PASSWORD`

The runner calls the existing authenticated `POST /api/v1/platform/schools` provisioning endpoint. It does not connect directly to MongoDB or bypass Platform Admin authorization, transactions, password hashing, or audit logging.

The created tenant and administrator remain **pending**. Activate the school through the existing Platform Admin workflow. A duplicate slug or tenant-scoped administrator email is rejected by the API; the runner does not overwrite an existing school.

Bootstrap configurations use `version: 1`, a `school` object, optional `branding` and `login` objects. Branding colours must be six-digit hex values; external logo URLs must use HTTPS. Login layout supports `split` and `centered`.

No destructive reset command is provided. Tenant deletion/reset remains out of scope until the tenant-data dependency audit is completed.
