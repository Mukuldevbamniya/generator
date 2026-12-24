import { index, integer, jsonb, pgTable, real, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    videoId: text("video_id").notNull(),
    title: text("title"),
    channel: text("channel"),
    videoDuration: real("video_duration"),
    status: text("status").notNull().default("queued"),
    progress: integer("progress").notNull().default(0),
    error: text("error"),
    notice: text("notice"),
    durations: jsonb("durations").$type<number[]>().notNull(),
    clipsPerDuration: integer("clips_per_duration").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    fit: text("fit").notNull(),
    cropX: real("crop_x").notNull().default(0.5),
    /** Interest curve across the whole video, resampled for the chart. */
    curve: jsonb("curve").$type<number[]>(),
    /** "replays" when YouTube heatmap data was available, otherwise "audio". */
    signalSource: text("signal_source"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("jobs_status_created_idx").on(table.status, table.createdAt)],
);

export const clips = pgTable(
  "clips",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    duration: integer("duration").notNull(),
    rank: integer("rank").notNull(),
    start: real("start").notNull(),
    score: integer("score").notNull(),
    replayRatio: real("replay_ratio"),
    filename: text("filename").notNull(),
    size: integer("size").notNull(),
  },
  (table) => [index("clips_job_idx").on(table.jobId)],
);

export type JobRow = typeof jobs.$inferSelect;
export type ClipRow = typeof clips.$inferSelect;
