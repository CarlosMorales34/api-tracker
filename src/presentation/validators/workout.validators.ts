import { z } from 'zod';

// Same limit as the DECIMAL(6,2) weight column.
const weightSchema = z.number().nonnegative().max(9999.99).nullable();

const workoutExerciseSchema = z
  .object({
    exerciseId: z.string().uuid().nullable().optional(),
    name: z.string().max(255),
    weight: z.number().nonnegative().nullable(),
    isBodyweight: z.boolean().optional().default(false),
    sets: z.number().int().min(1).max(50),
    reps: z.array(z.number().int().min(1)).min(1).max(50),
    // Older clients send only `weight`.
    setWeights: z.array(weightSchema).min(1).max(50).nullable().optional(),
  })
  .refine((exercise) => !exercise.setWeights || exercise.setWeights.length === exercise.reps.length, {
    message: 'setWeights must have one entry per set in reps',
    path: ['setWeights'],
  });

export const createWorkoutSchema = z.object({
  workoutDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  sourceRoutineId: z.string().uuid().nullable().optional(),
  durationSeconds: z.number().int().min(1),
  comments: z.string().max(2000).nullable(),
  exercises: z.array(workoutExerciseSchema).min(1).max(30),
});

export const updateWorkoutSchema = z.object({
  workoutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationSeconds: z.number().int().min(1),
  comments: z.string().max(2000).nullable(),
  exercises: z.array(workoutExerciseSchema).min(1).max(30),
});

export const updateTrainingSettingsSchema = z.object({
  restWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
});
