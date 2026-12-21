"""Back up SQLite and copy all journal data into an empty local PostgreSQL database."""
import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from sqlalchemy import URL, create_engine, select, text

from app.db import engine
from app.models import ConsultationShare, DailyObservation, Period, Session, SymptomLog, User

TABLES = tuple(model.__table__ for model in (User, Session, Period, SymptomLog, ConsultationShare, DailyObservation))
SEQUENCED = (User.__table__, Period.__table__, ConsultationShare.__table__)


def backup_sqlite(source: Path, backup: Path):
    if not source.is_file():
        raise ValueError('SQLite source does not exist.')
    backup.parent.mkdir(parents=True, exist_ok=True)
    # Reserve the name without overwriting an earlier backup.
    backup.touch(exist_ok=False)
    with closing(sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True)) as original:
        with closing(sqlite3.connect(backup)) as snapshot:
            original.backup(snapshot)
            if snapshot.execute('PRAGMA integrity_check').fetchone() != ('ok',):
                raise ValueError('SQLite backup failed its integrity check.')
            if snapshot.execute('PRAGMA foreign_key_check').fetchone() is not None:
                raise ValueError('SQLite backup contains orphaned records.')


def copy_data(backup: Path):
    source = create_engine(URL.create('sqlite', database=str(backup.resolve())))
    try:
        with source.connect() as saved, engine.begin() as target:
            names = ', '.join(table.name for table in TABLES)
            target.execute(text(f'LOCK TABLE {names} IN ACCESS EXCLUSIVE MODE'))
            version_sql = text('SELECT version_num FROM alembic_version ORDER BY version_num')
            if saved.execute(version_sql).scalars().all() != target.execute(version_sql).scalars().all():
                raise ValueError('The SQLite and PostgreSQL schema revisions differ.')
            for table in TABLES:
                if target.execute(select(table).limit(1)).first() is not None:
                    raise ValueError(f'Target table {table.name} already contains records.')

            counts = {}
            for table in TABLES:
                ordered = select(table).order_by(*table.primary_key.columns)
                rows = saved.execute(ordered).mappings().all()
                if rows:
                    target.execute(table.insert(), [dict(row) for row in rows])
                if target.execute(ordered).mappings().all() != rows:
                    raise ValueError(f'Copied rows did not match source rows for {table.name}.')
                counts[table.name] = len(rows)
            for table in SEQUENCED:
                target.execute(text(
                    f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                    f"COALESCE(MAX(id), 1), COUNT(*) > 0) FROM {table.name}"
                ))
            return counts
    finally:
        source.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--backup', type=Path, required=True)
    args = parser.parse_args()
    if engine.dialect.name != 'postgresql' or engine.url.host not in {'127.0.0.1', 'localhost', '::1'}:
        parser.error('DATABASE_URL must point to a local PostgreSQL instance.')
    backup_sqlite(args.source, args.backup)
    counts = copy_data(args.backup)
    print(json.dumps({'backup': str(args.backup.resolve()), 'verified_rows': counts}, indent=2))


if __name__ == '__main__':
    main()
