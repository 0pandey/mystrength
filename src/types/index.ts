export type Language = 'en' | 'th';
export type ThemeMode = 'light' | 'dark' | 'system';
export type WeightUnit = 'kg' | 'lb';

/**
 * Weight recording conventions:
 * - barbell: combined plate weight on BOTH sides, EXCLUDING the barbell.
 * - dumbbell: weight per single hand.
 * - cable: displayed stack/cable weight.
 * - machine_stack: displayed pin-selected stack weight.
 * - machine_plate: combined added plate weight (plus optional startingResistanceKg).
 * - bodyweight: bodyweight + optional external added load.
 * - cardio: distance/duration/pace based (no external weight).
 */
export type WeightConvention =
  | 'barbell'
  | 'dumbbell'
  | 'cable'
  | 'machine_stack'
  | 'machine_plate'
  | 'bodyweight'
  | 'cardio';

export type EquipmentType =
  | 'barbell'
  | 'dumbbell'
  | 'cable'
  | 'machine_stack'
  | 'machine_plate'
  | 'bodyweight'
  | 'running'
  | 'cardio_machine'
  | 'kettlebell'
  | 'band';

export type ExerciseCategory =
  | 'Powerlifting'
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Biceps'
  | 'Triceps'
  | 'Quadriceps'
  | 'Hamstrings'
  | 'Glutes'
  | 'Calves'
  | 'Core'
  | 'Cardio'
  | 'Bodyweight';

export type MuscleGroup =
  | 'Quadriceps'
  | 'Hamstrings'
  | 'Glutes'
  | 'Calves'
  | 'Chest'
  | 'Back'
  | 'Lats'
  | 'Upper Back'
  | 'Lower Back'
  | 'Shoulders'
  | 'Rear Delts'
  | 'Biceps'
  | 'Triceps'
  | 'Forearms'
  | 'Core'
  | 'Cardiovascular'
  | 'Full Body';

export type FormQuality = 'good' | 'acceptable' | 'poor';
export type RirValue = '0' | '1' | '2' | '3' | '4' | '5+' | 'unknown';
export type SetClassification = 'warmup' | 'working';
export type ProgressionMode = 'linear' | 'double' | 'none';

/** ISO Monday-first day index: 0 = Monday ... 6 = Sunday */
export type DayOfWeekIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface UserProfile {
  id: 'default';
  name: string;
  heightCm: number;
  baselineWeightKg: number;
  longTermGoalWeightKg: number;
  skeletalMuscleMassKg: number;
  bodyFatMassKg: number;
  bodyFatPercentage: number;
  bmi: number;
  visceralFatLevel: number;
  estimatedBmrKcal: number;
  inBodyScore: number;
  initialMeasurementDate: string; // YYYY-MM-DD
  primaryGoal: string;
  secondaryGoal: string;
  dailyStepsBaseline: number;
  proteinMinGrams: number;
  proteinMaxGrams: number;
  nutritionRoutine: string;
  runningDistanceKm: number;
  trainingLevel: string;
  gymName: string;
  updatedAt: string;
}

export interface AppSettings {
  id: 'default';
  theme: ThemeMode;
  language: Language;
  weightUnit: WeightUnit;
  barbellWeightKg: number;
  barbellWeightVerified: boolean;
  availablePlatesKg: number[]; // Per-side plate sizes e.g. [25, 20, 15, 10, 5, 2.5, 1.25]
  defaultBarbellIncrementKg: number; // Combined plate weight increment, default 2.5
  defaultDumbbellIncrementKg: number; // Per hand increment, default 1
  defaultMachineIncrementKg: number; // Stack/cable increment, default 2.5
  defaultPlateMachineIncrementKg: number; // Plate machine combined increment, default 5
  defaultMainRestSeconds: number;
  defaultAccessoryRestSeconds: number;
  autoStartRestTimer: boolean;
  restTimerSound: boolean;
  sessionsRequiredForProgression: number; // default 1, configurable to 2+
  conservativeProgression: boolean;
  useRecoveryInRecommendations: boolean;
  showTotalBarbellLoadSecondary: boolean;
  backupReminderDays: number;
  lastBackupAt?: string;
  updatedAt: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  nameTh?: string;
  category: ExerciseCategory;
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  equipment: EquipmentType;
  weightConvention: WeightConvention;
  isMainLift: boolean;
  powerliftingLift?: 'squat' | 'bench' | 'deadlift';
  progressionMode: ProgressionMode;
  defaultSets: number;
  defaultReps: number;
  repRangeMin: number;
  repRangeMax: number;
  weightIncrementKg: number;
  startingResistanceKg?: number;
  defaultRestSeconds: number;
  instructions: string[];
  cues: string[];
  commonMistakes: string[];
  alternatives: string[];
  imageUrl?: string;
  videoUrl?: string;
  isCustom: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineExerciseItem {
  id: string; // unique row id inside routine
  exerciseId: string;
  targetSets: number;
  targetReps: number;
  repRangeMin?: number;
  repRangeMax?: number;
  recommendedWeightKg: number; // follows exercise weightConvention
  isCalibrated: boolean;
  restSeconds: number;
  enabled: boolean;
  temporarilySkipped?: boolean;
  notes?: string;
}

export interface RunningTarget {
  distanceKm: number;
  intensity: 'Easy' | 'Moderate' | 'Tempo' | 'Recovery';
  notes?: string;
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  nameTh?: string;
  subtitle?: string;
  kind: 'strength' | 'running' | 'mixed';
  accentColor: 'blue' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'cyan';
  exercises: RoutineExerciseItem[];
  runningTarget?: RunningTarget;
  isArchived?: boolean;
  isSystemTemplate?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyTemplateSlot {
  dayIndex: DayOfWeekIndex; // 0 = Monday .. 6 = Sunday
  routineId: string | null; // null = Rest day
  restLabel?: 'Rest' | 'Complete Rest' | 'Active Recovery';
}

export interface WeeklyProgramTemplate {
  id: 'default';
  name: string;
  slots: WeeklyTemplateSlot[]; // always length 7 (0..6)
  updatedAt: string;
}

export interface WeekScheduleOverride {
  id: string; // weekStartMonday YYYY-MM-DD
  weekStartDate: string; // YYYY-MM-DD (Monday)
  slots: WeeklyTemplateSlot[]; // length 7 override for this specific week
  skippedDates: Record<string, { reason?: string; skippedAt: string }>; // keyed by YYYY-MM-DD
  updatedAt: string;
}

export interface LoggedSet {
  id: string;
  setNumber: number;
  classification: SetClassification;
  weightKg: number; // Entered/displayed according to exercise weightConvention
  reps: number;
  rir?: RirValue;
  formQuality?: FormQuality;
  completed: boolean;
  completedAt?: string;
  notes?: string;
}

export interface LoggedExercise {
  id: string;
  exerciseId: string;
  /** Snapshotted metadata so historical logs never break if exercise/program changes */
  exerciseNameSnapshot: string;
  equipmentSnapshot: EquipmentType;
  weightConventionSnapshot: WeightConvention;
  barbellWeightKgSnapshot: number;
  startingResistanceKgSnapshot?: number;
  targetSets: number;
  targetReps: number;
  repRangeMin?: number;
  repRangeMax?: number;
  recommendedWeightKg?: number;
  restSeconds: number;
  skipped: boolean;
  painReported?: boolean;
  painNote?: string;
  notes?: string;
  sets: LoggedSet[];
}

export interface RunningSessionData {
  plannedDistanceKm: number;
  actualDistanceKm: number;
  durationSeconds?: number;
  averagePaceSecPerKm?: number;
  averageHeartRateBpm?: number;
  perceivedEffort?: 'Easy' | 'Moderate' | 'Challenging' | 'Hard';
  completed: boolean;
  notes?: string;
}

export type WorkoutStatus = 'completed' | 'partial' | 'skipped';
export type WorkoutRecordKind = 'program' | 'custom' | 'baseline_assessment';

export interface WorkoutRecord {
  id: string;
  date: string; // YYYY-MM-DD local date
  startedAt: string; // ISO timestamp
  finishedAt: string; // ISO timestamp
  durationSeconds: number;
  routineId: string | null;
  routineNameSnapshot: string;
  kind: WorkoutRecordKind;
  status: WorkoutStatus;
  workoutType: 'strength' | 'running' | 'mixed';
  exercises: LoggedExercise[];
  running?: RunningSessionData;
  bodyWeightKgSnapshot?: number;
  notes?: string;
  updatedAt: string;
}

export interface ActiveRestTimer {
  startedAtMs: number;
  durationSeconds: number;
  endTimeMs: number;
  exerciseName: string;
  pausedRemainingSeconds?: number;
}

export interface ActiveWorkoutState {
  id: 'current';
  date: string; // YYYY-MM-DD
  startedAt: string;
  pausedAt?: string;
  accumulatedPauseSeconds: number;
  routineId: string | null;
  routineName: string;
  workoutType: 'strength' | 'running' | 'mixed';
  activeExerciseIndex: number;
  exercises: LoggedExercise[];
  running?: RunningSessionData;
  notes: string;
  restTimer: ActiveRestTimer | null;
  updatedAt: string;
}

export interface BodyMeasurement {
  id: string;
  date: string; // YYYY-MM-DD
  recordedAt: string;
  weightKg?: number;
  bodyFatPercentage?: number;
  bodyFatMassKg?: number;
  skeletalMuscleMassKg?: number;
  bmi?: number;
  inBodyScore?: number;
  visceralFatLevel?: number;
  estimatedBmrKcal?: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  isHistoricalEstimate?: boolean;
  notes?: string;
}

export type PainArea =
  | 'Lower Back'
  | 'Upper Back'
  | 'Knees'
  | 'Hips'
  | 'Shoulders'
  | 'Elbows'
  | 'Wrists'
  | 'Ankles'
  | 'Neck'
  | 'Other';

export interface PainReportItem {
  area: PainArea;
  severity: 'mild' | 'moderate' | 'severe';
  description?: string;
}

export interface RecoveryLog {
  id: string;
  date: string; // YYYY-MM-DD
  recordedAt: string;
  sleepHours?: number;
  sleepQuality?: 1 | 2 | 3 | 4 | 5; // 1=very poor, 5=excellent
  energyLevel?: 1 | 2 | 3 | 4 | 5;
  muscleSoreness?: 1 | 2 | 3 | 4 | 5; // 1=fresh, 5=very sore
  stressLevel?: 1 | 2 | 3 | 4 | 5; // 1=low, 5=high
  proteinGrams?: number;
  painReports: PainReportItem[];
  notes?: string;
}

export interface CompetitionRecord {
  id: string;
  date: string;
  federationOrMeet: string;
  bodyWeightKg: number;
  lift: 'squat' | 'bench' | 'deadlift';
  totalBarbellWeightKg: number;
  notes?: string;
}

export type RecommendationAction =
  | 'increase'
  | 'maintain'
  | 'decrease'
  | 'insufficient-data';

export type RecommendationConfidence = 'high' | 'medium' | 'low';

export interface WeightRecommendation {
  exerciseId: string;
  exerciseName: string;
  routineId: string | null;
  routineName?: string;
  weightConvention: WeightConvention;
  previousWeightKg: number | null;
  currentTargetWeightKg: number;
  suggestedWeightKg: number;
  previousRepsSummary?: string;
  suggestedTargetReps?: number;
  action: RecommendationAction;
  confidence: RecommendationConfidence;
  reason: string;
  safetyAlert?: boolean;
  isCalibrated: boolean;
}

export interface RecommendationDecision {
  id: string;
  decidedAt: string;
  exerciseId: string;
  routineId: string | null;
  previousWeightKg: number;
  suggestedWeightKg: number;
  appliedWeightKg: number;
  decision: 'accepted' | 'rejected' | 'overridden';
  reasonSnapshot: string;
}

export interface AppMetaEntry {
  key: string;
  value: string;
  updatedAt: string;
}

export interface BackupPayloadV1 {
  app: 'MyStrength';
  schemaVersion: 1;
  exportedAt: string;
  data: {
    profile: UserProfile;
    settings: AppSettings;
    exercises: ExerciseDefinition[];
    routines: WorkoutRoutine[];
    weeklyTemplate: WeeklyProgramTemplate;
    weekOverrides: WeekScheduleOverride[];
    workouts: WorkoutRecord[];
    bodyMeasurements: BodyMeasurement[];
    recoveryLogs: RecoveryLog[];
    competitionRecords: CompetitionRecord[];
    recommendationDecisions: RecommendationDecision[];
  };
}
