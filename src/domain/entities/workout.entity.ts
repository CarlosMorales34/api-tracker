export interface WorkoutExerciseProps {
  id: string;
  workoutId: string;
  name: string;
  exerciseId?: string | null;
  // Para ejercicios de peso corporal (dominadas, lagartijas), este campo
  // deja de significar "cuánto pesas" y pasa a ser peso ADICIONAL (ej.
  // dominadas lastradas) -- null/0 = sin peso extra. Ver isBodyweight.
  weight: number | null;
  // "De peso corporal" -- el usuario no tiene que inventar un número de
  // libras para dominadas/lagartijas; `weight` queda libre para el peso
  // extra opcional en variantes lastradas.
  isBodyweight: boolean;
  sets: number;
  reps: number[];
  // One weight per set, only when the sets differ; otherwise `weight` applies
  // to every set. `weight` then holds the heaviest set.
  setWeights?: (number | null)[] | null;
  sortOrder: number;
}

// The weight of each set, one per entry of `reps`.
export function expandSetWeights(
  weight: number | null,
  setWeights: (number | null)[] | null | undefined,
  reps: number[],
): (number | null)[] {
  return reps.map((_, index) => (setWeights ? setWeights[index] ?? null : weight));
}

// What gets stored for a submitted exercise. Sets that all weigh the same are a
// single weight, the same shape older clients send.
export function normalizeSetWeights(
  weight: number | null,
  setWeights: (number | null)[] | null | undefined,
): { weight: number | null; setWeights: (number | null)[] | null } {
  if (!setWeights || setWeights.length === 0) return { weight, setWeights: null };
  const [first = null] = setWeights;
  if (setWeights.every((value) => value === first)) return { weight: first, setWeights: null };
  const loads = setWeights.filter((value): value is number => value !== null);
  return { weight: loads.length > 0 ? Math.max(...loads) : null, setWeights };
}

export class WorkoutExercise {
  private constructor(private readonly props: WorkoutExerciseProps) {}

  static fromPersistence(props: WorkoutExerciseProps): WorkoutExercise {
    return new WorkoutExercise(props);
  }

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get weight(): number | null {
    return this.props.weight;
  }

  get isBodyweight(): boolean {
    return this.props.isBodyweight;
  }

  get sets(): number {
    return this.props.sets;
  }

  get reps(): number[] {
    return this.props.reps;
  }

  get setWeights(): (number | null)[] {
    return expandSetWeights(this.props.weight, this.props.setWeights, this.props.reps);
  }

  get totalReps(): number {
    return this.props.reps.reduce((sum, r) => sum + r, 0);
  }

  // Volumen = suma de peso x repeticiones de cada serie; 0 si no hay peso
  // registrado (ejercicios de peso corporal no deberían dominar la gráfica).
  get volume(): number {
    const weights = this.setWeights;
    return this.props.reps.reduce((sum, reps, index) => sum + (weights[index] ?? 0) * reps, 0);
  }

  toJSON() {
    return {
      id: this.props.id,
      name: this.props.name,
      exerciseId: this.props.exerciseId ?? null,
      weight: this.props.weight,
      isBodyweight: this.props.isBodyweight,
      sets: this.props.sets,
      reps: this.props.reps,
      setWeights: this.setWeights,
    };
  }
}

export interface WorkoutProps {
  id: string;
  userId: string;
  workoutDate: string;
  // Rutina de la que se originó este entrenamiento (si el usuario usó "Usar
  // rutina" al registrarlo), null si fue libre. Se fija solo al crear, no
  // se toca en update.
  sourceRoutineId: string | null;
  durationSeconds: number;
  comments: string | null;
  exercises: WorkoutExercise[];
}

export class Workout {
  private constructor(private readonly props: WorkoutProps) {}

  static fromPersistence(props: WorkoutProps): Workout {
    return new Workout(props);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get workoutDate(): string {
    return this.props.workoutDate;
  }

  get sourceRoutineId(): string | null {
    return this.props.sourceRoutineId;
  }

  get durationSeconds(): number {
    return this.props.durationSeconds;
  }

  get comments(): string | null {
    return this.props.comments;
  }

  get exercises(): WorkoutExercise[] {
    return this.props.exercises;
  }

  get totalVolume(): number {
    return this.props.exercises.reduce((sum, ex) => sum + ex.volume, 0);
  }

  toJSON() {
    return {
      id: this.props.id,
      workoutDate: this.props.workoutDate,
      sourceRoutineId: this.props.sourceRoutineId,
      durationSeconds: this.props.durationSeconds,
      comments: this.props.comments,
      exercises: this.props.exercises.map((ex) => ex.toJSON()),
    };
  }
}
