import type { MuscleGroup } from '../../shared/utils/muscle-groups';

export interface CatalogExercise {
  id: string;
  name: string;
  aliases: string[];
  recordCount: number;
  // Absent while the database cannot store it; null = not classified.
  muscleGroup?: MuscleGroup | null;
}

export interface ExerciseCatalogRepository {
  list(userId: string): Promise<CatalogExercise[]>;
  create(userId: string, name: string): Promise<CatalogExercise>;
  rename(userId: string, id: string, name: string): Promise<void>;
  merge(userId: string, sourceId: string, targetId: string): Promise<void>;
  setMuscleGroup(userId: string, id: string, muscleGroup: MuscleGroup | null): Promise<void>;
}
