import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "@/db";
import { kickQueue } from "./queue";

/** Brings the database up to date, then resumes any job a restart interrupted. */
export async function startServer() {
  try {
    await pool.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'clips'
        ) AND NOT EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'clips'
            AND column_name = 'job_id'
        ) THEN
          DROP TABLE "public"."clips" CASCADE;
        END IF;
      END $$;
    `);
    await migrate(db, { migrationsFolder: path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
    kickQueue();
  } catch (error) {
    console.error("[startup] database setup failed", error);
  }
}
