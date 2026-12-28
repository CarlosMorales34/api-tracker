import { ExerciseSessionEntry, WorkoutRepository } from '../../../domain/repositories/workout.repository';
import { normalizeExerciseName } from '../../../shared/utils/exercise-name';

// What the user did the last time they trained each exercise, to prefill the
// next session. Deliberately unbounded in time and session count: an exercise
// done months ago still has to come back.
export class GetLastExercisePerformanceUseCase {
  constructor(private readonly workoutRepository: WorkoutRepository) {}

  async execute(userId: string): Promise<ExerciseSessionEntry[]> {
    const entries = await this.workoutRepository.findExerciseEntries(userId);
    // Entries arrive newest first, so the first one seen per exercise wins.
    const latest = new Map<string, ExerciseSessionEntry>();
    for (const entry of entries) {
      const key = entry.exerciseId ?? `name:${normalizeExerciseName(entry.name)}`;
      if (!latest.has(key)) latest.set(key, entry);
    }
    return [...latest.values()];
  }
}
