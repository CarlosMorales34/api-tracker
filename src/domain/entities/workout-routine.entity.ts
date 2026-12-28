export interface WorkoutRoutineExerciseProps {
  id: string;
  routineId: string;
  name: string;
  exerciseId?: string | null;
  targetSets: number;
  targetReps: number;
  // Peso ADICIONAL sugerido si isBodyweight=true (ej. dominadas lastradas);
  // peso absoluto si es false. Ver WorkoutExerciseProps.
  suggestedWeight: number | null;
  isBodyweight: boolean;
  // Superset: rest comes after the next exercise too.
  supersetWithNext?: boolean;
  sortOrder: number;
}

export class WorkoutRoutineExercise {
  private constructor(private readonly props: WorkoutRoutineExerciseProps) {}

  static fromPersistence(props: WorkoutRoutineExerciseProps): WorkoutRoutineExercise {
    return new WorkoutRoutineExercise(props);
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get targetSets(): number {
    return this.props.targetSets;
  }

  get targetReps(): number {
    return this.props.targetReps;
  }

  get suggestedWeight(): number | null {
    return this.props.suggestedWeight;
  }

  get isBodyweight(): boolean {
    return this.props.isBodyweight;
  }

  toJSON() {
    return {
      id: this.props.id,
      name: this.props.name,
      exerciseId: this.props.exerciseId ?? null,
      targetSets: this.props.targetSets,
      targetReps: this.props.targetReps,
      suggestedWeight: this.props.suggestedWeight,
      isBodyweight: this.props.isBodyweight,
      supersetWithNext: this.props.supersetWithNext ?? false,
    };
  }
}

export interface WorkoutRoutineProps {
  id: string;
  userId: string;
  name: string;
  weekday: number | null;
  weekdays?: number[];
  exercises: WorkoutRoutineExercise[];
}

export class WorkoutRoutine {
  private constructor(private readonly props: WorkoutRoutineProps) {}

  static fromPersistence(props: WorkoutRoutineProps): WorkoutRoutine {
    return new WorkoutRoutine(props);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get name(): string {
    return this.props.name;
  }

  get weekday(): number | null {
    return this.props.weekday;
  }

  get exercises(): WorkoutRoutineExercise[] {
    return this.props.exercises;
  }

  toJSON() {
    return {
      id: this.props.id,
      name: this.props.name,
      weekday: this.props.weekday,
      weekdays: this.props.weekdays ?? (this.props.weekday === null ? [] : [this.props.weekday]),
      exercises: this.props.exercises.map((ex) => ex.toJSON()),
    };
  }
}
