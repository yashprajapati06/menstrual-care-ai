# Local PostgreSQL migration

The journal connects to PostgreSQL on `127.0.0.1:5433` using the connection string in `apps/api/.env`. The app uses the `menstrual_care` database. Integration tests use the separate `menstrual_care_test` database. The active cluster is in `%LOCALAPPDATA%\MenstrualCareAI\postgresql\data`.

## Start this workspace again

From the repository root, read the path to the local Windows cluster and start it if needed:

```powershell
$pg = (Get-Content .local-postgres/cluster-path.txt -Raw).Trim()
& "$pg/pgsql/bin/pg_ctl.exe" -D "$pg/data" status
# Run the next line only if the server is stopped.
& "$pg/pgsql/bin/pg_ctl.exe" -D "$pg/data" -l "$pg/postgresql.log" start
```

Then use the two terminal commands in the [main README](../../README.md). The PostgreSQL server uses a permanent per-user folder with an ASCII path. It is started manually and listens only on loopback.

## Back up and check a restore

From the repository root, run the following in PowerShell. `pg_dump` and `pg_restore` prompt for the application database password from `apps/api/.env`. Use a database administrator to create the separate, empty restore database. The administrator account is only needed for that provisioning step.

```powershell
$pg = (Get-Content .local-postgres/cluster-path.txt -Raw).Trim()
$dump = Join-Path $pg ('backups/menstrual-care-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump')
& "$pg/pgsql/bin/pg_dump.exe" -h 127.0.0.1 -p 5433 -U menstrual_care -W -Fc -f $dump menstrual_care
& "$pg/pgsql/bin/createdb.exe" -h 127.0.0.1 -p 5433 -U menstrual_admin -W -O menstrual_care menstrual_care_restore
& "$pg/pgsql/bin/pg_restore.exe" -h 127.0.0.1 -p 5433 -U menstrual_care -W -d menstrual_care_restore --no-owner --single-transaction --exit-on-error $dump
cd apps/api
../../.venv/Scripts/python.exe -m scripts.verify_postgresql_restore --restore-db menstrual_care_restore
```

Pause writes during the dump and comparison so later journal changes do not affect the check. The verifier compares all public table contents and the tracked ID sequence values. The restore target is a disposable database. The tested target was removed after verification. Keep dumps private because they contain account data, journal records and other database contents.

For the Temp-to-AppData move, the app was stopped, a fresh custom-format dump was taken, and PostgreSQL was shut down cleanly before its files were copied. The copied dump's SHA-256 matched the original. PostgreSQL then started from AppData on the same port. The old Temp cluster was left stopped as a rollback copy.

## How the data was moved

1. Stop the SQLite API so there are no writes during the switch.
2. Start PostgreSQL and point `DATABASE_URL` at an empty PostgreSQL application database. Run the following from `apps/api`:

   ```powershell
   ../../.venv/Scripts/python.exe -m alembic upgrade head
   ../../.venv/Scripts/python.exe -m scripts.migrate_sqlite_to_postgres --source menstrual-care.db --backup ../../.local-postgres/pre-postgresql.sqlite3
   ```

3. The script uses SQLite's backup API, validates the snapshot, and copies users before their related records in one PostgreSQL transaction. It preserves IDs, checks every row against the snapshot, and advances the ID sequences. It requires matching schema revisions and refuses to overwrite an existing backup or copy into a populated target.
4. Restart FastAPI with the PostgreSQL connection string. Visit the journal and sign in with an existing account. The stored password hashes and session records were carried across. Normal session expiry still applies.
5. To exercise the tests against PostgreSQL, set `TEST_DATABASE_URL` to the connection string for the **empty** local `menstrual_care_test` database and run `../../.venv/Scripts/python.exe -m pytest tests -q` from `apps/api`. The fixture creates and removes its tables in that disposable database.

The original SQLite file remains in `apps/api`. The migration snapshot and a PostgreSQL recovery dump are under `.local-postgres/`. Treat both files as private. Starting the app against the old SQLite file would show data as it was at cutover. Changes made after cutover are in PostgreSQL.
