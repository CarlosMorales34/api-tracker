import { ExerciseSessionEntry, WorkoutRepository } from '../../../domain/repositories/workout.repository';
import { expandSetWeights } from '../../../domain/entities/workout.entity';
import { normalizeExerciseName } from '../../../shared/utils/exercise-name';

export interface DatedRecord {
  value: number;
  // First session that reached the value.
  date: string;
}

export interface ExerciseRecords {
  exerciseId: string | null;
  name: string;
  // Heaviest set; added weight for bodyweight exercises.
  maxWeight: DatedRecord | null;
  // Estimated (Epley), weighted exercises only.
  bestOneRepMax: (DatedRecord & { weight: number; reps: number }) | null;
  // Most reps in a set without added weight, bodyweight exercises only.
  bestBodyweightReps: DatedRecord | null;
}

function estimateOneRepMax(weight: number, reps: number): number {
  return reps === 1 ? weight : Math.round(weight * (1 + reps / 30) * 10) / 10;
}

// Personal records per exercise over the whole history.
export class GetExerciseRecordsUseCase {
  constructor(private readonly workoutRepository: WorkoutRepository) {}

  async execute(userId: string): Promise<ExerciseRecords[]> {
    const entries = await this.workoutRepository.findExerciseEntries(userId);
    const byExercise = new Map<string, ExerciseRecords>();
    // Entries arrive newest first, so a tie moves the date back to the first time.
    for (const entry of entries) {
      const key = entry.exerciseId ?? `name:${normalizeExerciseName(entry.name)}`;
      const records = byExercise.get(key) ?? {
        exerciseId: entry.exerciseId,
        name: entry.name,
        maxWeight: null,
        bestOneRepMax: null,
        bestBodyweightReps: null,
      };
      byExercise.set(key, records);
      this.addSets(records, entry);
    }
    return [...byExercise.values()].filter(
      (records) => records.maxWeight || records.bestOneRepMax || records.bestBodyweightReps,
    );
  }

  private addSets(records: ExerciseRecords, entry: ExerciseSessionEntry): void {
    const date = entry.workoutDate;
    const weights = expandSetWeights(entry.weight, entry.setWeights, entry.reps);
    entry.reps.forEach((reps, index) => {
      if (reps < 1) return;
      const weight = weights[index] ?? 0;
      if (entry.isBodyweight && weight === 0 && reps >= (records.bestBodyweightReps?.value ?? 0)) {
        records.bestBodyweightReps = { value: reps, date };
      }
      if (weight <= 0) return;
      if (weight >= (records.maxWeight?.value ?? 0)) records.maxWeight = { value: weight, date };
      if (entry.isBodyweight) return;
      const value = estimateOneRepMax(weight, reps);
      if (value >= (records.bestOneRepMax?.value ?? 0)) records.bestOneRepMax = { value, weight, reps, date };
    });
  }
}
