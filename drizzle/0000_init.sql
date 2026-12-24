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
		EXECUTE 'DROP TABLE "public"."clips" CASCADE';
	END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "clips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"duration" integer NOT NULL,
	"rank" integer NOT NULL,
	"start" real NOT NULL,
	"score" integer NOT NULL,
	"replay_ratio" real,
	"filename" text NOT NULL,
	"size" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"video_id" text NOT NULL,
	"title" text,
	"channel" text,
	"video_duration" real,
	"status" text DEFAULT 'queued' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"error" text,
	"notice" text,
	"durations" jsonb NOT NULL,
	"clips_per_duration" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"fit" text NOT NULL,
	"crop_x" real DEFAULT 0.5 NOT NULL,
	"curve" jsonb,
	"signal_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "clips" ADD CONSTRAINT "clips_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "clips_job_idx" ON "clips" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "jobs_status_created_idx" ON "jobs" USING btree ("status","created_at");