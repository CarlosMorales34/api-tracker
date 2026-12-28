import { WorkoutRoutine } from '../entities/workout-routine.entity';

export interface WorkoutRoutineExerciseInput {
  exerciseId?: string | null;
  name: string;
  targetSets: number;
  targetReps: number;
  suggestedWeight: number | null;
  isBodyweight: boolean;
  supersetWithNext?: boolean;
}

export interface WorkoutRoutineInput {
  name: string;
  weekday: number | null;
  weekdays?: number[];
  exercises: WorkoutRoutineExerciseInput[];
}

export interface WorkoutRoutineRepository {
  create(userId: string, input: WorkoutRoutineInput): Promise<WorkoutRoutine>;
  // null = la rutina no existe o no pertenece a userId.
  update(userId: string, routineId: string, input: WorkoutRoutineInput): Promise<WorkoutRoutine | null>;
  findAllByUserId(userId: string): Promise<WorkoutRoutine[]>;
  delete(userId: string, routineId: string): Promise<void>;
}
