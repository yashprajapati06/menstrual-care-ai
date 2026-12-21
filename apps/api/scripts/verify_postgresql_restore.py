"""Verify a local PostgreSQL restore against the configured application database."""
import argparse
import json

from sqlalchemy import create_engine, inspect, text

from app.db import engine


def snapshot(connection):
    inspector = inspect(connection)
    preparer = connection.dialect.identifier_preparer
    result = {}
    for name in inspector.get_table_names(schema='public'):
        table = 'public.' + preparer.quote(name)
        primary_key = inspector.get_pk_constraint(name, schema='public')['constrained_columns']
        if not primary_key:
            raise ValueError(f'Cannot verify table without a primary key: {name}')
        ordered_by = ', '.join(preparer.quote(column) for column in primary_key)
        rows = connection.execute(text(f'SELECT * FROM {table} ORDER BY {ordered_by}'))
        result[name] = (list(rows.keys()), rows.all())
    sequences = connection.execute(text(
        "SELECT sequencename, last_value FROM pg_sequences WHERE schemaname = 'public' ORDER BY sequencename"
    )).all()
    return result, sequences


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--restore-db', required=True)
    args = parser.parse_args()
    if (engine.dialect.name != 'postgresql' or engine.url.host not in {'localhost', '127.0.0.1', '::1'}
            or engine.url.database == args.restore_db):
        parser.error('Configure local PostgreSQL and name a separate restore database.')
    restored_engine = create_engine(engine.url.set(database=args.restore_db))
    try:
        with engine.connect() as source, restored_engine.connect() as restored:
            source_tables, source_sequences = snapshot(source)
            restored_tables, restored_sequences = snapshot(restored)
            if not source_tables or source_tables.keys() != restored_tables.keys():
                raise ValueError('Source and restored table sets differ.')
            counts = {}
            for name, source_table in sorted(source_tables.items()):
                if source_table != restored_tables[name]:
                    raise ValueError(f'Restored contents differ for {name}.')
                counts[name] = len(source_table[1])
            if source_sequences != restored_sequences:
                raise ValueError('Restored sequences differ.')
            print(json.dumps({'restored_rows_verified': counts, 'sequences_verified': len(source_sequences)}, indent=2))
    finally:
        restored_engine.dispose()


if __name__ == '__main__':
    main()
