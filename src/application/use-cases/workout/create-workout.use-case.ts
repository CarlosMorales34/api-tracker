import { Workout } from '../../../domain/entities/workout.entity';
import { WorkoutRepository } from '../../../domain/repositories/workout.repository';
import { todayDateOnly } from '../../../shared/utils/week';
import { CreateWorkoutDto, CreateWorkoutExerciseDto } from '../../dtos/create-workout.dto';
import { normalizeSetWeights } from '../../../domain/entities/workout.entity';
import { DomainError } from '../../../domain/errors/domain.error';

type Input = Omit<CreateWorkoutDto, 'exercises'> & {
  exercises: (CreateWorkoutExerciseDto & { setWeights?: (number | null)[] | null })[];
};

export class CreateWorkoutUseCase {
  constructor(private readonly workoutRepository: WorkoutRepository) {}

  async execute(userId: string, dto: Input): Promise<Workout> {
    const validExercises = dto.exercises.filter((ex) => ex.name.trim().length > 0);
    if (validExercises.length === 0) {
      throw new DomainError('El entrenamiento necesita al menos un ejercicio con nombre');
    }

    return this.workoutRepository.create(userId, {
      workoutDate: dto.workoutDate ?? todayDateOnly(),
      sourceRoutineId: dto.sourceRoutineId ?? null,
      durationSeconds: dto.durationSeconds,
      comments: dto.comments && dto.comments.trim().length > 0 ? dto.comments.trim() : null,
      exercises: validExercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        name: ex.name.trim(),
        ...normalizeSetWeights(ex.weight, ex.setWeights),
        isBodyweight: ex.isBodyweight ?? false,
        sets: ex.sets,
        reps: ex.reps,
      })),
    });
  }
}
