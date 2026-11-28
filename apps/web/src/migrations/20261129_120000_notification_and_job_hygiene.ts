import { sql, type MigrateDownArgs, type MigrateUpArgs } from '@payloadcms/db-d1-sqlite'

/** Job runs record why a run failed, and a (job, status, window) index serves run counts and the cursor lookup. Notifications already have `user_readAt_createdAt_idx`. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`job_runs\` ADD COLUMN \`error\` text;`)
  await db.run(sql`CREATE INDEX \`job_status_windowStart_idx\` ON \`job_runs\` (\`job\`,\`status\`,\`window_start\`);`)
}

/** Drops only the index and the failure text; run rows remain. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`job_status_windowStart_idx\`;`)
  await db.run(sql`ALTER TABLE \`job_runs\` DROP COLUMN \`error\`;`)
}
