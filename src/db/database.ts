import Dexie, { type Table } from 'dexie';
import type {
  ActiveWorkoutState,
  AppMetaEntry,
  AppSettings,
  BodyMeasurement,
  CompetitionRecord,
  ExerciseDefinition,
  RecommendationDecision,
  RecoveryLog,
  UserProfile,
  WeeklyProgramTemplate,
  WeekScheduleOverride,
  WorkoutRecord,
  WorkoutRoutine,
} from '../types';
import { BUILTIN_EXERCISES } from '../data/exerciseLibrary';
import {
  createInitialRoutines,
  createInitialWeeklyTemplate,
  INITIAL_APP_SETTINGS,
  INITIAL_BASELINE_ASSESSMENT,
  INITIAL_BODY_MEASUREMENT,
  INITIAL_USER_PROFILE,
} from '../data/initialSeed';

export const CURRENT_DB_SCHEMA_VERSION = 2;

export class MyStrengthDatabase extends Dexie {
  meta!: Table<AppMetaEntry, string>;
  profile!: Table<UserProfile, string>;
  settings!: Table<AppSettings, string>;
  exercises!: Table<ExerciseDefinition, string>;
  routines!: Table<WorkoutRoutine, string>;
  weeklyTemplates!: Table<WeeklyProgramTemplate, string>;
  weekOverrides!: Table<WeekScheduleOverride, string>;
  workouts!: Table<WorkoutRecord, string>;
  activeWorkout!: Table<ActiveWorkoutState, string>;
  bodyMeasurements!: Table<BodyMeasurement, string>;
  recoveryLogs!: Table<RecoveryLog, string>;
  competitionRecords!: Table<CompetitionRecord, string>;
  recommendationDecisions!: Table<RecommendationDecision, string>;

  constructor(dbName = 'MyStrengthDB') {
    super(dbName);

    // Version 1 base schema
    this.version(1).stores({
      meta: 'key',
      profile: 'id',
      settings: 'id',
      exercises: 'id, category, equipment, isCustom, isArchived, powerliftingLift',
      routines: 'id, kind, isArchived',
      weeklyTemplates: 'id',
      weekOverrides: 'id, weekStartDate',
      workouts: 'id, date, routineId, kind, status, workoutType, startedAt',
      activeWorkout: 'id',
      bodyMeasurements: 'id, date, recordedAt',
      recoveryLogs: 'id, date, recordedAt',
      competitionRecords: 'id, date, lift',
      recommendationDecisions: 'id, decidedAt, exerciseId, routineId',
    });

    // Version 2 safe migration: guarantees any future/upgraded fields on settings or exercises have safe defaults
    this.version(2)
      .stores({
        meta: 'key',
        profile: 'id',
        settings: 'id',
        exercises: 'id, category, equipment, isCustom, isArchived, powerliftingLift',
        routines: 'id, kind, isArchived',
        weeklyTemplates: 'id',
        weekOverrides: 'id, weekStartDate',
        workouts: 'id, date, routineId, kind, status, workoutType, startedAt',
        activeWorkout: 'id',
        bodyMeasurements: 'id, date, recordedAt',
        recoveryLogs: 'id, date, recordedAt',
        competitionRecords: 'id, date, lift',
        recommendationDecisions: 'id, decidedAt, exerciseId, routineId',
      })
      .upgrade(async (tx) => {
        await tx
          .table<AppSettings, string>('settings')
          .toCollection()
          .modify((s) => {
            if (typeof s.sessionsRequiredForProgression !== 'number') {
              s.sessionsRequiredForProgression = 1;
            }
            if (typeof s.showTotalBarbellLoadSecondary !== 'boolean') {
              s.showTotalBarbellLoadSecondary = true;
            }
            if (!Array.isArray(s.availablePlatesKg) || s.availablePlatesKg.length === 0) {
              s.availablePlatesKg = [25, 20, 15, 10, 5, 2.5, 1.25];
            }
          });
      });
  }
}

export const db = new MyStrengthDatabase();

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently populates initial personal profile, settings, exercise library,
 * baseline InBody measurement, Nov 19 strength assessment, and PPL+Powerlifting+Run
 * weekly program on first launch. Safe across concurrent calls & page reloads.
 */
export async function ensureDatabaseSeeded(targetDb: MyStrengthDatabase = db): Promise<void> {
  if (targetDb === db && seedPromise) {
    return seedPromise;
  }

  const runSeed = async () => {
    await targetDb.transaction(
      'rw',
      [
        targetDb.meta,
        targetDb.profile,
        targetDb.settings,
        targetDb.exercises,
        targetDb.routines,
        targetDb.weeklyTemplates,
        targetDb.workouts,
        targetDb.bodyMeasurements,
      ],
      async () => {
        const seededFlag = await targetDb.meta.get('seeded_v1');
        if (seededFlag?.value === 'true') {
          // Even after initial seeding, ensure any newly added built-in exercises exist without overwriting user edits
          const existingIds = new Set((await targetDb.exercises.toCollection().primaryKeys()) as string[]);
          const missingBuiltins = BUILTIN_EXERCISES.filter((e) => !existingIds.has(e.id));
          if (missingBuiltins.length > 0) {
            await targetDb.exercises.bulkAdd(missingBuiltins);
          }
          return;
        }

        const existingProfile = await targetDb.profile.get('default');
        if (!existingProfile) {
          await targetDb.profile.put({ ...INITIAL_USER_PROFILE });
        }

        const existingSettings = await targetDb.settings.get('default');
        if (!existingSettings) {
          await targetDb.settings.put({ ...INITIAL_APP_SETTINGS });
        }

        const existingExerciseCount = await targetDb.exercises.count();
        if (existingExerciseCount === 0) {
          await targetDb.exercises.bulkPut(BUILTIN_EXERCISES.map((e) => ({ ...e })));
        }

        const existingRoutineCount = await targetDb.routines.count();
        if (existingRoutineCount === 0) {
          await targetDb.routines.bulkPut(createInitialRoutines());
        }

        const existingTemplate = await targetDb.weeklyTemplates.get('default');
        if (!existingTemplate) {
          await targetDb.weeklyTemplates.put(createInitialWeeklyTemplate());
        }

        const existingBaselineAssessment = await targetDb.workouts.get(
          INITIAL_BASELINE_ASSESSMENT.id
        );
        if (!existingBaselineAssessment) {
          await targetDb.workouts.put(structuredClone(INITIAL_BASELINE_ASSESSMENT));
        }

        const existingBaselineBody = await targetDb.bodyMeasurements.get(
          INITIAL_BODY_MEASUREMENT.id
        );
        if (!existingBaselineBody) {
          await targetDb.bodyMeasurements.put({ ...INITIAL_BODY_MEASUREMENT });
        }

        await targetDb.meta.put({
          key: 'seeded_v1',
          value: 'true',
          updatedAt: new Date().toISOString(),
        });
      }
    );
  };

  if (targetDb === db) {
    seedPromise = runSeed().finally(() => {
      seedPromise = null;
    });
    return seedPromise;
  }

  return runSeed();
}

/**
 * Resets the training program (system routines, weekly template, and week overrides)
 * back to the initial trainer PPL + Powerlifting + 5 km Run template WITHOUT deleting
 * any workout history, baseline assessments, body measurements, recovery logs, or custom exercises.
 */
export async function resetProgramToInitialTemplate(
  targetDb: MyStrengthDatabase = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.routines, targetDb.weeklyTemplates, targetDb.weekOverrides, targetDb.exercises],
    async () => {
      // Restore built-in exercises (unarchive any archived built-ins needed by program)
      for (const builtin of BUILTIN_EXERCISES) {
        const current = await targetDb.exercises.get(builtin.id);
        if (!current) {
          await targetDb.exercises.put({ ...builtin });
        } else if (current.isArchived) {
          await targetDb.exercises.update(builtin.id, { isArchived: false });
        }
      }

      // Restore the 5 default system routines while preserving any custom user-created routines
      const initialRoutines = createInitialRoutines();
      await targetDb.routines.bulkPut(initialRoutines);

      // Reset weekly template and clear week-specific schedule overrides
      await targetDb.weeklyTemplates.put({
        ...createInitialWeeklyTemplate(),
        updatedAt: new Date().toISOString(),
      });
      await targetDb.weekOverrides.clear();
    }
  );
}

/**
 * Explicitly clears all personal data and re-seeds the clean initial baseline,
 * OR leaves completely clean and re-seeds fresh template.
 */
export async function resetAllPersonalDataAndReseed(
  targetDb: MyStrengthDatabase = db
): Promise<void> {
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
      targetDb.activeWorkout,
      targetDb.bodyMeasurements,
      targetDb.recoveryLogs,
      targetDb.competitionRecords,
      targetDb.recommendationDecisions,
    ],
    async () => {
      await Promise.all([
        targetDb.meta.clear(),
        targetDb.profile.clear(),
        targetDb.settings.clear(),
        targetDb.exercises.clear(),
        targetDb.routines.clear(),
        targetDb.weeklyTemplates.clear(),
        targetDb.weekOverrides.clear(),
        targetDb.workouts.clear(),
        targetDb.activeWorkout.clear(),
        targetDb.bodyMeasurements.clear(),
        targetDb.recoveryLogs.clear(),
        targetDb.competitionRecords.clear(),
        targetDb.recommendationDecisions.clear(),
      ]);
    }
  );
  await ensureDatabaseSeeded(targetDb);
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const already = await navigator.storage.persisted();
    if (already) return { supported: true, persisted: true };
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: granted };
  } catch {
    return { supported: true, persisted: false };
  }
}
