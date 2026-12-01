import type { Queryable } from '@openmaic/storage/document/pg';
import { applySchemaMigrations } from '@openmaic/storage/pg-migrations';

export const ICEBREAKER_MIGRATIONS = {
  store: 'learner-icebreaker',
  migrations: [
    {
      version: 1,
      name: 'first-visit-profile-and-events',
      up: `
        CREATE TABLE icebreaker_profiles (
          owner_id TEXT PRIMARY KEY,
          completed BOOLEAN NOT NULL DEFAULT FALSE,
          profiled BOOLEAN NOT NULL DEFAULT FALSE,
          goal TEXT,
          interest_domain TEXT,
          nickname TEXT
        );
        CREATE TABLE icebreaker_events (
          owner_id TEXT NOT NULL,
          session_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          entry_type TEXT NOT NULL,
          teacher_assigned BOOLEAN NOT NULL,
          course_id TEXT,
          domain TEXT,
          elapsed_ms BIGINT NOT NULL,
          recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (owner_id, session_id, event_type)
        );`,
    },
  ],
};

export const ensureIcebreakerSchema = (db: Queryable) =>
  applySchemaMigrations(db, ICEBREAKER_MIGRATIONS);
