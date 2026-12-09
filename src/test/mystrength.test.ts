import { describe, expect, it, beforeEach } from 'vitest';
import {
  ensureDatabaseSeeded,
  MyStrengthDatabase,
  resetProgramToInitialTemplate,
} from '../db/database';
import {
  detectScheduleRecoveryWarnings,
  moveOrSwapSlot,
  resolveWeekSchedule,
} from '../services/scheduleService';
import {
  buildLoggedExerciseFromDefinition,
  finishActiveWorkoutSession,
  makeId,
  saveActiveWorkoutState,
  startWorkoutSession,
} from '../services/workoutWorkflow';
import {
  generateExerciseRecommendation,
  generateRoutineRecommendations,
} from '../services/recommendationEngine';
import {
  calculateEpleyEstimated1RmKg,
  calculatePlatesPerSide,
  calculateTotalBarbellLoadKg,
  calculateWorkoutWorkingVolumeKg,
  computeExerciseBestMetrics,
} from '../services/weightCalculations';
import {
  compileWeeklyReport,
  formatWeeklyReportCsv,
  formatWeeklyReportMarkdown,
} from '../services/reportGenerator';
import {
  createFullBackupPayload,
  restoreFromBackup,
  validateBackupJson,
} from '../services/backupService';
import type { ExerciseDefinition } from '../types';

let testDbCounter = 0;
async function createSeededTestDb(): Promise<MyStrengthDatabase> {
  testDbCounter += 1;
  const instance = new MyStrengthDatabase(`TestMyStrengthDB_${Date.now()}_${testDbCounter}`);
  await ensureDatabaseSeeded(instance);
  return instance;
}

describe('MyStrength Core Functional & Domain Suite', () => {
  let tdb: MyStrengthDatabase;

  beforeEach(async () => {
    tdb = await createSeededTestDb();
  });

  it('1. Seeds preconfigured profile, Nov 19 baseline assessment, and PPL+PL+Run program idempotently without duplicates', async () => {
    // Re-run seed multiple times to verify zero duplicate seed records
    await ensureDatabaseSeeded(tdb);
    await ensureDatabaseSeeded(tdb);

    const profile = await tdb.profile.get('default');
    expect(profile).toBeDefined();
    expect(profile?.heightCm).toBe(178);
    expect(profile?.baselineWeightKg).toBe(70.4);
    expect(profile?.longTermGoalWeightKg).toBe(78);
    expect(profile?.skeletalMuscleMassKg).toBe(32.3);
    expect(profile?.bodyFatMassKg).toBe(13.5);
    expect(profile?.bodyFatPercentage).toBe(19.2);
    expect(profile?.bmi).toBe(22.2);
    expect(profile?.visceralFatLevel).toBe(5);
    expect(profile?.estimatedBmrKcal).toBe(1598);
    expect(profile?.inBodyScore).toBe(75);
    expect(profile?.initialMeasurementDate).toBe('2026-11-19');
    expect(profile?.gymName).toBe('Home Fitness Club Ram 65');

    const settings = await tdb.settings.get('default');
    expect(settings?.barbellWeightKg).toBe(20);
    expect(settings?.barbellWeightVerified).toBe(false);

    const template = await tdb.weeklyTemplates.get('default');
    expect(template?.slots.map((s) => s.routineId)).toEqual([
      null, // Mon Rest
      'routine-legs', // Tue Legs
      'routine-push', // Wed Push
      'routine-pull', // Thu Pull
      null, // Fri Complete Rest
      'routine-powerlifting', // Sat Powerlifting Big 3
      'routine-run', // Sun Easy Run 5 km
    ]);

    const allWorkouts = await tdb.workouts.toArray();
    expect(allWorkouts.length).toBe(1);
    expect(allWorkouts[0].kind).toBe('baseline_assessment');

    // Poor-form Nov 19 lifts (Squat 40kg x 4 poor, Deadlift 60kg x 4 poor) must NOT count as valid PRs or e1RMs
    const squatBest = computeExerciseBestMetrics(
      'barbell-squat',
      'Barbell Squat',
      'barbell',
      allWorkouts,
      20
    );
    expect(squatBest.bestTrainingWeightKg).toBeNull(); // Baseline is not a completed program workout!
    expect(squatBest.bestEstimated1RmSourceSet?.enteredWeightKg).toBe(30); // Uses 30x8 good form, NOT 40x4 poor form!

    const deadliftBest = computeExerciseBestMetrics(
      'barbell-deadlift',
      'Barbell Deadlift',
      'barbell',
      allWorkouts,
      20
    );
    expect(deadliftBest.bestEstimated1RmSourceSet?.enteredWeightKg).toBe(40); // Uses 40x8 good form, NOT 60x4 poor form!
  });

  it('2 & 3. Moves Legs Day from Tuesday to Monday and Swaps two workout days cleanly + detects recovery conflicts', async () => {
    const template = (await tdb.weeklyTemplates.get('default'))!;

    // Move Legs Day from Tuesday (1) to Monday (0)
    const movedSlots = moveOrSwapSlot(template.slots, 1, 0, 'move');
    expect(movedSlots[0].routineId).toBe('routine-legs');
    expect(movedSlots[1].routineId).toBeNull(); // Tuesday becomes Rest

    // Swap Push Wednesday (2) and Pull Thursday (3)
    const swappedSlots = moveOrSwapSlot(movedSlots, 2, 3, 'swap');
    expect(swappedSlots[2].routineId).toBe('routine-pull');
    expect(swappedSlots[3].routineId).toBe('routine-push');

    // Place Legs on Friday (4) right next to Saturday Powerlifting (5) to verify recovery conflict warning
    const conflictSlots = moveOrSwapSlot(swappedSlots, 0, 4, 'move');
    const routinesMap = new Map((await tdb.routines.toArray()).map((r) => [r.id, r]));
    const exercisesMap = new Map((await tdb.exercises.toArray()).map((e) => [e.id, e]));
    const warnings = detectScheduleRecoveryWarnings(conflictSlots, routinesMap, exercisesMap);
    expect(warnings.length).toBeGreaterThan(0);
    expect(warnings.some((w) => w.id.startsWith('adj-lower'))).toBe(true);
  });

  it('4 & 5. Adds a custom exercise, logs a workout with it, and removes it from program without losing historical records', async () => {
    const customEx: ExerciseDefinition = {
      id: 'custom-pendlay-row',
      name: 'Pendlay Barbell Row',
      category: 'Back',
      primaryMuscles: ['Back', 'Upper Back'],
      secondaryMuscles: ['Biceps'],
      equipment: 'barbell',
      weightConvention: 'barbell',
      isMainLift: false,
      progressionMode: 'double',
      defaultSets: 3,
      defaultReps: 8,
      repRangeMin: 6,
      repRangeMax: 10,
      weightIncrementKg: 2.5,
      defaultRestSeconds: 120,
      instructions: ['Row explosively from dead stop on floor.'],
      cues: ['Flat horizontal torso'],
      commonMistakes: ['Jerking with lumbar spine'],
      alternatives: [],
      isCustom: true,
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await tdb.exercises.put(customEx);

    const pullRoutine = (await tdb.routines.get('routine-pull'))!;
    await tdb.routines.update('routine-pull', {
      exercises: [
        ...pullRoutine.exercises,
        {
          id: 'ri-custom-1',
          exerciseId: customEx.id,
          targetSets: 3,
          targetReps: 8,
          repRangeMin: 6,
          repRangeMax: 10,
          recommendedWeightKg: 15,
          isCalibrated: false,
          restSeconds: 120,
          enabled: true,
        },
      ],
    });

    const settings = (await tdb.settings.get('default'))!;
    const exercisesMap = new Map((await tdb.exercises.toArray()).map((e) => [e.id, e]));
    const updatedPull = (await tdb.routines.get('routine-pull'))!;

    const active = await startWorkoutSession({
      routine: updatedPull,
      date: '2026-12-03',
      exercisesMap,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
      targetDb: tdb,
    });

    // Mark custom exercise sets complete
    const withCompleted = {
      ...active,
      exercises: active.exercises.map((ex) => ({
        ...ex,
        sets: ex.sets.map((s) => ({
          ...s,
          completed: true,
          formQuality: 'good' as const,
          rir: '2' as const,
        })),
      })),
    };
    await saveActiveWorkoutState(withCompleted, tdb);
    const { record } = await finishActiveWorkoutSession({
      active: withCompleted,
      latestBodyWeightKg: 70.6,
      targetDb: tdb,
    });

    // Now delete custom exercise from routine AND exercise table
    await tdb.routines.update('routine-pull', {
      exercises: pullRoutine.exercises,
    });
    await tdb.exercises.delete(customEx.id);

    // Historical workout record must still preserve original exerciseNameSnapshot, weights, and sets!
    const savedHistory = await tdb.workouts.get(record.id);
    const preservedEx = savedHistory?.exercises.find(
      (e) => e.exerciseId === 'custom-pendlay-row'
    );
    expect(preservedEx).toBeDefined();
    expect(preservedEx?.exerciseNameSnapshot).toBe('Pendlay Barbell Row');
    expect(preservedEx?.sets.length).toBe(3);
    expect(preservedEx?.sets[0].weightKg).toBe(15);
  });

  it('6, 7, 8, 9 & 10. Active workout supports replacing exercise, adding/removing sets, persisting across refresh/reopen, and finishing cleanly', async () => {
    const settings = (await tdb.settings.get('default'))!;
    const exercisesMap = new Map((await tdb.exercises.toArray()).map((e) => [e.id, e]));
    const legsRoutine = (await tdb.routines.get('routine-legs'))!;

    const started = await startWorkoutSession({
      routine: legsRoutine,
      date: '2026-12-08',
      exercisesMap,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
      targetDb: tdb,
    });

    expect(started.exercises.length).toBe(4);
    expect(started.exercises[1].exerciseId).toBe('leg-press');

    // 6. Replace Leg Press with Hack Squat Machine during active workout
    const hackSquat = exercisesMap.get('hack-squat-machine')!;
    const replacement = buildLoggedExerciseFromDefinition({
      exercise: hackSquat,
      targetSets: 3,
      targetReps: 10,
      recommendedWeightKg: 20,
      restSeconds: 120,
      settings,
    });
    started.exercises[1] = replacement;

    // 7. Add an extra 4th set to Barbell Squat, and remove 1 set from Hack Squat
    started.exercises[0].sets.push({
      id: makeId('set'),
      setNumber: 4,
      classification: 'working',
      weightKg: 20,
      reps: 5,
      completed: true,
      formQuality: 'good',
      rir: '2',
    });
    started.exercises[1].sets = started.exercises[1].sets.slice(0, 2);

    // Complete first set & start rest timer
    started.exercises[0].sets[0].completed = true;
    started.exercises[0].sets[0].formQuality = 'good';
    started.exercises[0].sets[0].rir = '3';
    started.restTimer = {
      startedAtMs: Date.now(),
      durationSeconds: 180,
      endTimeMs: Date.now() + 180_000,
      exerciseName: 'Barbell Squat',
    };

    await saveActiveWorkoutState(started, tdb);

    // 9 & 10. Simulate browser refresh / reopening a brand-new Dexie connection to the same IndexedDB name
    const dbName = tdb.name;
    tdb.close();
    const reopenedDb = new MyStrengthDatabase(dbName);
    await ensureDatabaseSeeded(reopenedDb);

    const resumed = await reopenedDb.activeWorkout.get('current');
    expect(resumed).toBeDefined();
    expect(resumed?.routineName).toBe('Legs — Squat Focus');
    expect(resumed?.exercises[1].exerciseId).toBe('hack-squat-machine');
    expect(resumed?.exercises[0].sets.length).toBe(4);
    expect(resumed?.exercises[1].sets.length).toBe(2);
    expect(resumed?.restTimer?.exerciseName).toBe('Barbell Squat');

    // 8. Complete remaining sets and finish workout
    for (const ex of resumed!.exercises) {
      for (const s of ex.sets) {
        s.completed = true;
        s.formQuality = 'good';
        s.rir = '2';
      }
    }
    const { record, nextRecommendations } = await finishActiveWorkoutSession({
      active: resumed!,
      latestBodyWeightKg: 70.4,
      targetDb: reopenedDb,
    });

    expect(record.status).toBe('completed');
    expect(await reopenedDb.activeWorkout.get('current')).toBeUndefined();
    expect(nextRecommendations.length).toBeGreaterThan(0);
    tdb = reopenedDb;
  });

  it('11 & 12. Recommendation engine produces accurate increase, maintain, decrease, double progression, context separation, and blocks progression on poor form or pain', async () => {
    const settings = (await tdb.settings.get('default'))!;
    const squat = (await tdb.exercises.get('barbell-squat'))!;
    const inclineDb = (await tdb.exercises.get('incline-dumbbell-press'))!;
    const legsRoutine = (await tdb.routines.get('routine-legs'))!;
    const plRoutine = (await tdb.routines.get('routine-powerlifting'))!;
    const pushRoutine = (await tdb.routines.get('routine-push'))!;

    // A) Before any program workout: Squat on Legs Day returns insufficient-data conservative starting weight 20 kg
    const initialRec = generateExerciseRecommendation({
      exercise: squat,
      routineItem: legsRoutine.exercises[0],
      routine: legsRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
    });
    expect(initialRec.action).toBe('insufficient-data');
    expect(initialRec.suggestedWeightKg).toBe(20);

    // B) Complete 3x5 @ 20 kg on Legs Day with Good form & RIR 2 -> INCREASE to 22.5 kg!
    await tdb.workouts.put({
      id: 'wk-legs-clean',
      date: '2026-12-01',
      startedAt: '2026-12-01T10:00:00.000Z',
      finishedAt: '2026-12-01T11:00:00.000Z',
      durationSeconds: 3600,
      routineId: 'routine-legs',
      routineNameSnapshot: 'Legs — Squat Focus',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-01T11:00:00.000Z',
      exercises: [
        {
          id: 'lex-sq-1',
          exerciseId: 'barbell-squat',
          exerciseNameSnapshot: 'Barbell Squat',
          equipmentSnapshot: 'barbell',
          weightConventionSnapshot: 'barbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 3,
          targetReps: 5,
          restSeconds: 180,
          skipped: false,
          sets: [1, 2, 3].map((n) => ({
            id: `s-${n}`,
            setNumber: n,
            classification: 'working',
            weightKg: 20,
            reps: 5,
            rir: '2',
            formQuality: 'good',
            completed: true,
          })),
        },
      ],
    });

    const increaseRec = generateExerciseRecommendation({
      exercise: squat,
      routineItem: legsRoutine.exercises[0],
      routine: legsRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
    });
    expect(increaseRec.action).toBe('increase');
    expect(increaseRec.previousWeightKg).toBe(20);
    expect(increaseRec.suggestedWeightKg).toBe(22.5);

    // C) Separate routine context: Powerlifting Saturday Squat (3x4 @ 25 kg with RIR 1 acceptable-but-hard) -> MAINTAIN 25 kg on PL day while Legs Day keeps its own context!
    await tdb.workouts.put({
      id: 'wk-pl-hard',
      date: '2026-12-05',
      startedAt: '2026-12-05T10:00:00.000Z',
      finishedAt: '2026-12-05T11:00:00.000Z',
      durationSeconds: 3600,
      routineId: 'routine-powerlifting',
      routineNameSnapshot: 'Powerlifting — Big 3',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-05T11:00:00.000Z',
      exercises: [
        {
          id: 'lex-sq-pl',
          exerciseId: 'barbell-squat',
          exerciseNameSnapshot: 'Barbell Squat',
          equipmentSnapshot: 'barbell',
          weightConventionSnapshot: 'barbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 3,
          targetReps: 4,
          restSeconds: 180,
          skipped: false,
          sets: [1, 2, 3].map((n) => ({
            id: `spl-${n}`,
            setNumber: n,
            classification: 'working',
            weightKg: 25,
            reps: 4,
            rir: '1', // High effort (RIR < 2)
            formQuality: 'acceptable',
            completed: true,
          })),
        },
      ],
    });

    const plMaintainRec = generateExerciseRecommendation({
      exercise: squat,
      routineItem: plRoutine.exercises[0],
      routine: plRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
    });
    expect(plMaintainRec.action).toBe('maintain');
    expect(plMaintainRec.suggestedWeightKg).toBe(25);

    // Legs day still uses Legs day context (20 -> 22.5)!
    const legsStillSeparate = generateExerciseRecommendation({
      exercise: squat,
      routineItem: legsRoutine.exercises[0],
      routine: legsRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
    });
    expect(legsStillSeparate.action).toBe('increase');
    expect(legsStillSeparate.suggestedWeightKg).toBe(22.5);

    // D) Poor Form -> DECREASE recommendation
    await tdb.workouts.put({
      id: 'wk-legs-poor-form',
      date: '2026-12-08',
      startedAt: '2026-12-08T10:00:00.000Z',
      finishedAt: '2026-12-08T11:00:00.000Z',
      durationSeconds: 3600,
      routineId: 'routine-legs',
      routineNameSnapshot: 'Legs — Squat Focus',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-08T11:00:00.000Z',
      exercises: [
        {
          id: 'lex-sq-poor',
          exerciseId: 'barbell-squat',
          exerciseNameSnapshot: 'Barbell Squat',
          equipmentSnapshot: 'barbell',
          weightConventionSnapshot: 'barbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 3,
          targetReps: 5,
          restSeconds: 180,
          skipped: false,
          sets: [
            {
              id: 'sp-1',
              setNumber: 1,
              classification: 'working',
              weightKg: 22.5,
              reps: 5,
              rir: '1',
              formQuality: 'good',
              completed: true,
            },
            {
              id: 'sp-2',
              setNumber: 2,
              classification: 'working',
              weightKg: 22.5,
              reps: 4,
              rir: '0',
              formQuality: 'poor',
              completed: true,
            },
            {
              id: 'sp-3',
              setNumber: 3,
              classification: 'working',
              weightKg: 22.5,
              reps: 3,
              rir: '0',
              formQuality: 'poor',
              completed: true,
            },
          ],
        },
      ],
    });

    const decreaseRec = generateExerciseRecommendation({
      exercise: squat,
      routineItem: legsRoutine.exercises[0],
      routine: legsRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
    });
    expect(decreaseRec.action).toBe('decrease');
    expect(decreaseRec.suggestedWeightKg).toBe(20);

    // E) Pain reported in recovery log -> Blocks progression & triggers safety alert!
    await tdb.workouts.put({
      id: 'wk-push-top-range',
      date: '2026-12-08',
      startedAt: '2026-12-08T12:00:00.000Z',
      finishedAt: '2026-12-08T13:00:00.000Z',
      durationSeconds: 3000,
      routineId: 'routine-push',
      routineNameSnapshot: 'Push — Bench Focus',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-08T13:00:00.000Z',
      exercises: [
        {
          id: 'lex-inc-db',
          exerciseId: 'incline-dumbbell-press',
          exerciseNameSnapshot: 'Incline Dumbbell Press',
          equipmentSnapshot: 'dumbbell',
          weightConventionSnapshot: 'dumbbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 2,
          targetReps: 10,
          repRangeMin: 8,
          repRangeMax: 12,
          restSeconds: 120,
          skipped: false,
          sets: [
            {
              id: 'idb-1',
              setNumber: 1,
              classification: 'working',
              weightKg: 8,
              reps: 12,
              rir: '2',
              formQuality: 'good',
              completed: true,
            },
            {
              id: 'idb-2',
              setNumber: 2,
              classification: 'working',
              weightKg: 8,
              reps: 12,
              rir: '2',
              formQuality: 'good',
              completed: true,
            },
          ],
        },
      ],
    });

    // Without pain: accessory double progression recommends +1 kg (8 -> 9 kg/hand) and resets target reps to 8!
    const doubleProgIncrease = generateExerciseRecommendation({
      exercise: inclineDb,
      routineItem: pushRoutine.exercises[1],
      routine: pushRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [],
      settings,
      referenceDateIso: '2026-12-08',
    });
    expect(doubleProgIncrease.action).toBe('increase');
    expect(doubleProgIncrease.suggestedWeightKg).toBe(9);
    expect(doubleProgIncrease.suggestedTargetReps).toBe(8);

    // With shoulder pain reported: MUST NOT recommend heavier load!
    const painBlockedRec = generateExerciseRecommendation({
      exercise: inclineDb,
      routineItem: pushRoutine.exercises[1],
      routine: pushRoutine,
      workouts: await tdb.workouts.toArray(),
      recoveryLogs: [
        {
          id: 'rec-pain-1',
          date: '2026-12-08',
          recordedAt: '2026-12-08T14:00:00.000Z',
          painReports: [{ area: 'Shoulders', severity: 'moderate' }],
        },
      ],
      settings,
      referenceDateIso: '2026-12-08',
    });
    expect(painBlockedRec.action).not.toBe('increase');
    expect(painBlockedRec.suggestedWeightKg).toBeLessThanOrEqual(8);
    expect(painBlockedRec.safetyAlert).toBe(true);
  });

  it('13 & 14. Computes plate-only vs total barbell load, per-side plates, Epley e1RM, and recalculates analytics when historical workout is edited', async () => {
    expect(calculateTotalBarbellLoadKg(20, 20)).toBe(40);
    const breakdown = calculatePlatesPerSide(20, [25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(breakdown.perSideKg).toBe(10);
    expect(breakdown.platesPerSide).toEqual([{ plateKg: 10, count: 1 }]);
    expect(breakdown.isExact).toBe(true);

    // Epley 1RM: 20 kg plates + 20 kg bar = 40 kg total * (1 + 5/30) = 46.7 kg
    const e1rm = calculateEpleyEstimated1RmKg({
      set: {
        id: 's1',
        setNumber: 1,
        classification: 'working',
        weightKg: 20,
        reps: 5,
        formQuality: 'good',
        completed: true,
      },
      convention: 'barbell',
      barbellWeightKg: 20,
    });
    expect(e1rm).toBe(46.7);

    // Poor form set returns null for e1RM
    expect(
      calculateEpleyEstimated1RmKg({
        set: {
          id: 's2',
          setNumber: 1,
          classification: 'working',
          weightKg: 50,
          reps: 5,
          formQuality: 'poor',
          completed: true,
        },
        convention: 'barbell',
        barbellWeightKg: 20,
      })
    ).toBeNull();

    // Save a Bench Press workout @ 12.5 kg plates x 5, then edit it to 15 kg plates x 5 and verify PR & volume recalculate
    const wkId = 'wk-edit-test';
    await tdb.workouts.put({
      id: wkId,
      date: '2026-12-07',
      startedAt: '2026-12-07T10:00:00.000Z',
      finishedAt: '2026-12-07T10:45:00.000Z',
      durationSeconds: 2700,
      routineId: 'routine-push',
      routineNameSnapshot: 'Push — Bench Focus',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-07T10:45:00.000Z',
      exercises: [
        {
          id: 'lex-bp',
          exerciseId: 'barbell-bench-press',
          exerciseNameSnapshot: 'Barbell Bench Press',
          equipmentSnapshot: 'barbell',
          weightConventionSnapshot: 'barbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 3,
          targetReps: 5,
          restSeconds: 180,
          skipped: false,
          sets: [
            {
              id: 'bp-1',
              setNumber: 1,
              classification: 'working',
              weightKg: 12.5,
              reps: 5,
              formQuality: 'good',
              rir: '2',
              completed: true,
            },
          ],
        },
      ],
    });

    const beforeEdit = computeExerciseBestMetrics(
      'barbell-bench-press',
      'Barbell Bench Press',
      'barbell',
      await tdb.workouts.toArray(),
      20
    );
    expect(beforeEdit.bestTrainingWeightKg).toBe(12.5);
    expect(
      calculateWorkoutWorkingVolumeKg((await tdb.workouts.get(wkId))!, 70.4)
    ).toBe(Math.round((12.5 + 20) * 5)); // 162.5 rounds to 163

    // Edit historical workout set to 25 kg plates x 5
    const existing = (await tdb.workouts.get(wkId))!;
    existing.exercises[0].sets[0].weightKg = 25;
    await tdb.workouts.put(existing);

    const afterEdit = computeExerciseBestMetrics(
      'barbell-bench-press',
      'Barbell Bench Press',
      'barbell',
      await tdb.workouts.toArray(),
      20
    );
    expect(afterEdit.bestTrainingWeightKg).toBe(25);
    expect(afterEdit.bestTrainingTotalLoadKg).toBe(45);
    expect(
      calculateWorkoutWorkingVolumeKg((await tdb.workouts.get(wkId))!, 70.4)
    ).toBe((25 + 20) * 5); // 225 kg
  });

  it('15, 16 & 17. Generates ChatGPT weekly report, exports/validates/restores full JSON backup (merge & replace), and resets program while preserving history', async () => {
    // Log a workout in week 2026-12-07
    await tdb.workouts.put({
      id: 'wk-report-1',
      date: '2026-12-08',
      startedAt: '2026-12-08T10:00:00.000Z',
      finishedAt: '2026-12-08T10:50:00.000Z',
      durationSeconds: 3000,
      routineId: 'routine-legs',
      routineNameSnapshot: 'Legs — Squat Focus',
      kind: 'program',
      status: 'completed',
      workoutType: 'strength',
      updatedAt: '2026-12-08T10:50:00.000Z',
      exercises: [
        {
          id: 'lex-r-sq',
          exerciseId: 'barbell-squat',
          exerciseNameSnapshot: 'Barbell Squat',
          equipmentSnapshot: 'barbell',
          weightConventionSnapshot: 'barbell',
          barbellWeightKgSnapshot: 20,
          targetSets: 3,
          targetReps: 5,
          restSeconds: 180,
          skipped: false,
          sets: [1, 2, 3].map((n) => ({
            id: `rsq-${n}`,
            setNumber: n,
            classification: 'working',
            weightKg: 20,
            reps: 5,
            rir: '2',
            formQuality: 'good',
            completed: true,
          })),
        },
      ],
    });

    const report = compileWeeklyReport({
      weekStartMonday: '2026-12-07',
      profile: (await tdb.profile.get('default'))!,
      settings: (await tdb.settings.get('default'))!,
      template: (await tdb.weeklyTemplates.get('default'))!,
      routines: await tdb.routines.toArray(),
      exercises: await tdb.exercises.toArray(),
      allWorkouts: await tdb.workouts.toArray(),
      bodyMeasurements: await tdb.bodyMeasurements.toArray(),
      recoveryLogs: await tdb.recoveryLogs.toArray(),
    });

    const md = formatWeeklyReportMarkdown(report, true);
    const csv = formatWeeklyReportCsv(report);
    expect(md).toContain('COMBINED PLATE WEIGHT ON BOTH SIDES EXCLUDING THE BARBELL');
    expect(md).toContain('Barbell Squat');
    expect(md).toContain('**20 kg × 5 reps** [Total load w/ 20kg bar: 40 kg]');
    expect(md).toContain('22.5 kg'); // Recommended next weight
    expect(csv).toContain('Barbell Squat,barbell,1,working,20,40,5,2,good');

    // Export full backup
    const backup = await createFullBackupPayload(tdb);
    const rawJson = JSON.stringify(backup);

    // Validate against a brand-new second DB
    const secondDb = await createSeededTestDb();
    const validation = await validateBackupJson(rawJson, secondDb);
    expect(validation.valid).toBe(true);
    expect(validation.summary?.newWorkoutsToImport).toBe(1); // wk-report-1 is new; baseline-assessment is duplicate!
    expect(validation.summary?.duplicateWorkoutsInDb).toBe(1);

    // Safe Merge skips duplicate baseline & imports wk-report-1
    const mergeRes = await restoreFromBackup(validation.payload!, 'merge', secondDb);
    expect(mergeRes.workoutsImported).toBe(1);
    expect(mergeRes.duplicatesSkipped).toBe(1);
    expect((await secondDb.workouts.toArray()).length).toBe(2);

    // Modify program template in secondDb, then resetProgramToInitialTemplate -> workout history MUST survive!
    await secondDb.weeklyTemplates.update('default', {
      slots: [
        { dayIndex: 0, routineId: 'routine-legs' },
        { dayIndex: 1, routineId: null, restLabel: 'Rest' },
        { dayIndex: 2, routineId: null, restLabel: 'Rest' },
        { dayIndex: 3, routineId: null, restLabel: 'Rest' },
        { dayIndex: 4, routineId: null, restLabel: 'Rest' },
        { dayIndex: 5, routineId: null, restLabel: 'Rest' },
        { dayIndex: 6, routineId: null, restLabel: 'Rest' },
      ],
    });
    await resetProgramToInitialTemplate(secondDb);

    const resetTmpl = await secondDb.weeklyTemplates.get('default');
    expect(resetTmpl?.slots[1].routineId).toBe('routine-legs'); // Restored to Tuesday
    expect((await secondDb.workouts.get('wk-report-1'))?.id).toBe('wk-report-1'); // History intact!

    // Test Replace restore mode
    await secondDb.workouts.delete('wk-report-1');
    expect(await secondDb.workouts.get('wk-report-1')).toBeUndefined();
    const replaceRes = await restoreFromBackup(validation.payload!, 'replace', secondDb);
    expect(replaceRes.workoutsImported).toBe(2);
    expect((await secondDb.workouts.get('wk-report-1'))?.id).toBe('wk-report-1');

    // Confirm schedule resolution works after restoration
    const resolved = resolveWeekSchedule({
      weekStartMonday: '2026-12-07',
      template: (await secondDb.weeklyTemplates.get('default'))!,
      routinesMap: new Map((await secondDb.routines.toArray()).map((r) => [r.id, r])),
      workouts: await secondDb.workouts.toArray(),
    });
    expect(resolved[1].completedWorkouts.length).toBe(1);

    // Confirm routine-level batch recommendations
    const recs = generateRoutineRecommendations({
      routine: (await secondDb.routines.get('routine-legs'))!,
      exercisesMap: new Map((await secondDb.exercises.toArray()).map((e) => [e.id, e])),
      workouts: await secondDb.workouts.toArray(),
      recoveryLogs: [],
      settings: (await secondDb.settings.get('default'))!,
    });
    expect(recs[0].suggestedWeightKg).toBe(22.5);
  });
});
