import type { BackupPayloadV1 } from '../types';
import { db, type MyStrengthDatabase } from '../db/database';
import {
  createInitialWeeklyTemplate,
  INITIAL_APP_SETTINGS,
  INITIAL_USER_PROFILE,
} from '../data/initialSeed';

export const CURRENT_BACKUP_SCHEMA_VERSION = 1;

export async function createFullBackupPayload(
  targetDb: MyStrengthDatabase = db
): Promise<BackupPayloadV1> {
  const [
    profile,
    settings,
    exercises,
    routines,
    weeklyTemplate,
    weekOverrides,
    workouts,
    bodyMeasurements,
    recoveryLogs,
    competitionRecords,
    recommendationDecisions,
  ] = await Promise.all([
    targetDb.profile.get('default'),
    targetDb.settings.get('default'),
    targetDb.exercises.toArray(),
    targetDb.routines.toArray(),
    targetDb.weeklyTemplates.get('default'),
    targetDb.weekOverrides.toArray(),
    targetDb.workouts.toArray(),
    targetDb.bodyMeasurements.toArray(),
    targetDb.recoveryLogs.toArray(),
    targetDb.competitionRecords.toArray(),
    targetDb.recommendationDecisions.toArray(),
  ]);

  const now = new Date().toISOString();
  if (settings) {
    await targetDb.settings.update('default', { lastBackupAt: now });
  }

  return {
    app: 'MyStrength',
    schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
    exportedAt: now,
    data: {
      profile: profile ?? { ...INITIAL_USER_PROFILE },
      settings: settings
        ? { ...settings, lastBackupAt: now }
        : { ...INITIAL_APP_SETTINGS, lastBackupAt: now },
      exercises,
      routines,
      weeklyTemplate: weeklyTemplate ?? createInitialWeeklyTemplate(),
      weekOverrides,
      workouts,
      bodyMeasurements,
      recoveryLogs,
      competitionRecords,
      recommendationDecisions,
    },
  };
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  payload?: BackupPayloadV1;
  summary?: {
    exportedAt: string;
    workoutsCount: number;
    exercisesCount: number;
    routinesCount: number;
    measurementsCount: number;
    recoveryLogsCount: number;
    duplicateWorkoutsInDb: number;
    newWorkoutsToImport: number;
  };
}

export async function validateBackupJson(
  rawJson: string,
  targetDb: MyStrengthDatabase = db
): Promise<BackupValidationResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      errors: ['Invalid JSON file format. Could not parse backup file.'],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, errors: ['Backup root must be a JSON object.'] };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];

  if (obj.app !== 'MyStrength') {
    errors.push('Unrecognized backup source: expected app === "MyStrength".');
  }
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion > CURRENT_BACKUP_SCHEMA_VERSION) {
    errors.push(
      `Unsupported backup schemaVersion (${String(obj.schemaVersion)}). Expected <= ${CURRENT_BACKUP_SCHEMA_VERSION}.`
    );
  }

  const data = obj.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') {
    errors.push('Missing "data" payload object in backup.');
  } else {
    if (!Array.isArray(data.exercises)) errors.push('Backup "data.exercises" must be an array.');
    if (!Array.isArray(data.routines)) errors.push('Backup "data.routines" must be an array.');
    if (!Array.isArray(data.workouts)) errors.push('Backup "data.workouts" must be an array.');
    if (!Array.isArray(data.bodyMeasurements)) {
      errors.push('Backup "data.bodyMeasurements" must be an array.');
    }
    if (!Array.isArray(data.recoveryLogs)) {
      errors.push('Backup "data.recoveryLogs" must be an array.');
    }

    if (Array.isArray(data.workouts)) {
      for (const w of data.workouts) {
        if (!w || typeof w !== 'object' || typeof (w as { id?: unknown }).id !== 'string') {
          errors.push('One or more workout records are missing a valid string "id".');
          break;
        }
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const payload = parsed as BackupPayloadV1;

  // Duplicate detection against existing IndexedDB records
  const existingWorkouts = await targetDb.workouts.toArray();
  const existingIds = new Set(existingWorkouts.map((w) => w.id));
  const existingFingerprints = new Set(
    existingWorkouts.map((w) => `${w.date}|${w.startedAt}|${w.routineNameSnapshot}`)
  );

  let duplicateWorkoutsInDb = 0;
  let newWorkoutsToImport = 0;

  for (const w of payload.data.workouts) {
    const fp = `${w.date}|${w.startedAt}|${w.routineNameSnapshot}`;
    if (existingIds.has(w.id) || existingFingerprints.has(fp)) {
      duplicateWorkoutsInDb++;
    } else {
      newWorkoutsToImport++;
    }
  }

  return {
    valid: true,
    errors: [],
    payload,
    summary: {
      exportedAt: payload.exportedAt,
      workoutsCount: payload.data.workouts.length,
      exercisesCount: payload.data.exercises.length,
      routinesCount: payload.data.routines.length,
      measurementsCount: payload.data.bodyMeasurements.length,
      recoveryLogsCount: payload.data.recoveryLogs.length,
      duplicateWorkoutsInDb,
      newWorkoutsToImport,
    },
  };
}

export interface RestoreResult {
  mode: 'replace' | 'merge';
  workoutsImported: number;
  duplicatesSkipped: number;
}

/**
 * Safely restores a validated backup payload in either 'replace' or 'merge' mode.
 * - 'replace': replaces all database tables atomically inside a single transaction (preserving any active unfinished workout ONLY if not replacing, so callers warn user first).
 * - 'merge': adds non-duplicate workouts, measurements, recovery logs, exercises, and routines while skipping duplicate IDs / timestamps.
 */
export async function restoreFromBackup(
  payload: BackupPayloadV1,
  mode: 'replace' | 'merge',
  targetDb: MyStrengthDatabase = db
): Promise<RestoreResult> {
  let workoutsImported = 0;
  let duplicatesSkipped = 0;

  await targetDb.transaction(
    'rw',
    [
      targetDb.meta,
      targetDb.profile,
      targetDb.settings,
      targetDb.exercises,
      targetDb.routines,
      targetDb.weeklyTemplates,
      targetDb.weekOverrides,
      targetDb.workouts,
      targetDb.bodyMeasurements,
      targetDb.recoveryLogs,
      targetDb.competitionRecords,
      targetDb.recommendationDecisions,
    ],
    async () => {
      const d = payload.data;

      if (mode === 'replace') {
        await Promise.all([
          targetDb.profile.clear(),
          targetDb.settings.clear(),
          targetDb.exercises.clear(),
          targetDb.routines.clear(),
          targetDb.weeklyTemplates.clear(),
          targetDb.weekOverrides.clear(),
          targetDb.workouts.clear(),
          targetDb.bodyMeasurements.clear(),
          targetDb.recoveryLogs.clear(),
          targetDb.competitionRecords.clear(),
          targetDb.recommendationDecisions.clear(),
        ]);

        if (d.profile) await targetDb.profile.put({ ...d.profile, id: 'default' });
        if (d.settings) await targetDb.settings.put({ ...d.settings, id: 'default' });
        if (d.exercises?.length) await targetDb.exercises.bulkPut(d.exercises);
        if (d.routines?.length) await targetDb.routines.bulkPut(d.routines);
        if (d.weeklyTemplate) {
          await targetDb.weeklyTemplates.put({ ...d.weeklyTemplate, id: 'default' });
        }
        if (d.weekOverrides?.length) await targetDb.weekOverrides.bulkPut(d.weekOverrides);
        if (d.workouts?.length) await targetDb.workouts.bulkPut(d.workouts);
        if (d.bodyMeasurements?.length) {
          await targetDb.bodyMeasurements.bulkPut(d.bodyMeasurements);
        }
        if (d.recoveryLogs?.length) await targetDb.recoveryLogs.bulkPut(d.recoveryLogs);
        if (d.competitionRecords?.length) {
          await targetDb.competitionRecords.bulkPut(d.competitionRecords);
        }
        if (d.recommendationDecisions?.length) {
          await targetDb.recommendationDecisions.bulkPut(d.recommendationDecisions);
        }

        await targetDb.meta.put({
          key: 'seeded_v1',
          value: 'true',
          updatedAt: new Date().toISOString(),
        });
        workoutsImported = d.workouts?.length ?? 0;
        return;
      }

      // MERGE MODE — preserve existing local records & skip duplicates
      const existingExerciseIds = new Set(
        (await targetDb.exercises.toCollection().primaryKeys()) as string[]
      );
      const newExercises = (d.exercises ?? []).filter((e) => !existingExerciseIds.has(e.id));
      if (newExercises.length > 0) await targetDb.exercises.bulkPut(newExercises);

      const existingRoutineIds = new Set(
        (await targetDb.routines.toCollection().primaryKeys()) as string[]
      );
      const newRoutines = (d.routines ?? []).filter((r) => !existingRoutineIds.has(r.id));
      if (newRoutines.length > 0) await targetDb.routines.bulkPut(newRoutines);

      const existingWorkouts = await targetDb.workouts.toArray();
      const existingWorkoutIds = new Set(existingWorkouts.map((w) => w.id));
      const existingWorkoutFingerprints = new Set(
        existingWorkouts.map((w) => `${w.date}|${w.startedAt}|${w.routineNameSnapshot}`)
      );

      for (const w of d.workouts ?? []) {
        const fp = `${w.date}|${w.startedAt}|${w.routineNameSnapshot}`;
        if (existingWorkoutIds.has(w.id) || existingWorkoutFingerprints.has(fp)) {
          duplicatesSkipped++;
        } else {
          await targetDb.workouts.put(w);
          existingWorkoutIds.add(w.id);
          existingWorkoutFingerprints.add(fp);
          workoutsImported++;
        }
      }

      const existingMeas = await targetDb.bodyMeasurements.toArray();
      const measKeys = new Set(existingMeas.map((m) => `${m.id}|${m.date}|${m.weightKg ?? ''}`));
      const measIds = new Set(existingMeas.map((m) => m.id));
      for (const m of d.bodyMeasurements ?? []) {
        const k = `${m.id}|${m.date}|${m.weightKg ?? ''}`;
        if (!measIds.has(m.id) && !measKeys.has(k)) {
          await targetDb.bodyMeasurements.put(m);
          measIds.add(m.id);
        }
      }

      const existingRec = await targetDb.recoveryLogs.toArray();
      const recIds = new Set(existingRec.map((r) => r.id));
      for (const r of d.recoveryLogs ?? []) {
        if (!recIds.has(r.id)) {
          await targetDb.recoveryLogs.put(r);
          recIds.add(r.id);
        }
      }

      const existingComp = await targetDb.competitionRecords.toArray();
      const compIds = new Set(existingComp.map((c) => c.id));
      for (const c of d.competitionRecords ?? []) {
        if (!compIds.has(c.id)) {
          await targetDb.competitionRecords.put(c);
          compIds.add(c.id);
        }
      }

      const existingDec = await targetDb.recommendationDecisions.toArray();
      const decIds = new Set(existingDec.map((x) => x.id));
      for (const x of d.recommendationDecisions ?? []) {
        if (!decIds.has(x.id)) {
          await targetDb.recommendationDecisions.put(x);
          decIds.add(x.id);
        }
      }
    }
  );

  return { mode, workoutsImported, duplicatesSkipped };
}
