# Data copy

A snapshot taken on 2026-12-31. The live data stays on the server; this copy does not update by itself.

- `database.sql`: the Stock Register PostgreSQL database. Restore into an empty database with `psql -d <database> -f database.sql`.
- `photos/`: item photos, named by their S3 object key. Upload them to the bucket keeping the same paths.

Logins and the older pages' data are in Supabase and are not included. This holds business data: keep the repository private.
