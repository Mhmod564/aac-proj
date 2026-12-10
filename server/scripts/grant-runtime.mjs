import pg from 'pg'

const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL })
await client.connect()
try {
  await client.query(`
    BEGIN;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aac_app;
    REVOKE INSERT, UPDATE, DELETE ON public.pictogram_assets FROM aac_app;
    REVOKE ALL ON public._prisma_migrations FROM aac_app;
    GRANT SELECT (migration_name, finished_at, rolled_back_at) ON public._prisma_migrations TO aac_app;
    COMMIT;`)
} finally {
  await client.end()
}
