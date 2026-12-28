import { randomUUID } from 'node:crypto';
import { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { Workout, WorkoutExercise, expandSetWeights } from '../../../../domain/entities/workout.entity';
import { DomainError } from '../../../../domain/errors/domain.error';
import { resolveExerciseIdentity } from './mysql-exercise-catalog.repository';
import {
  CreateWorkoutExerciseInput,
  CreateWorkoutInput,
  ExercisePerformancePoint,
  ExerciseSessionEntry,
  UpdateWorkoutInput,
  WorkoutRepository,
} from '../../../../domain/repositories/workout.repository';

interface WorkoutRow extends RowDataPacket {
  id: string;
  user_id: string;
  workout_date: string;
  source_routine_id: string | null;
  duration_seconds: number;
  comments: string | null;
}

interface WorkoutExerciseRow extends RowDataPacket {
  id: string;
  workout_id: string;
  name: string;
  exercise_id: string | null;
  weight: number | null;
  is_bodyweight: number;
  sets: number;
  // MariaDB's JSON type is a LONGTEXT alias (no native JSON wire type), so
  // mysql2 returns it as a raw string instead of auto-parsing. Real MySQL
  // (and newer MariaDB with true JSON support) auto-parses it into a real
  // array instead. Engine-dependent, so this must tolerate both shapes --
  // see parseReps below.
  reps: string | number[];
  // NULL when every set uses `weight` (and before migration 041).
  set_weights: string | (number | null)[] | null;
  sort_order: number;
}

function parseReps(value: string | number[]): number[] {
  return Array.isArray(value) ? value : (JSON.parse(value) as number[]);
}

function parseSetWeights(value: string | (number | null)[] | null | undefined): (number | null)[] | null {
  if (value === null || value === undefined) return null;
  return Array.isArray(value) ? value : (JSON.parse(value) as (number | null)[]);
}

export class MysqlWorkoutRepository implements WorkoutRepository {
  // Remembered only once true, so running migration 041 needs no restart.
  private setWeightsColumn = false;

  constructor(private readonly pool: Pool) {}

  async create(userId: string, input: CreateWorkoutInput): Promise<Workout> {
    const workoutId = randomUUID();
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        `INSERT INTO workouts (id, user_id, workout_date, source_routine_id, duration_seconds, comments)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [workoutId, userId, input.workoutDate, input.sourceRoutineId, input.durationSeconds, input.comments],
      );
      await this.insertExercises(connection, userId, workoutId, input.exercises);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const created = await this.findById(userId, workoutId);
    if (!created) throw new Error('Workout was created but could not be re-read');
    return created;
  }

  async update(userId: string, workoutId: string, input: UpdateWorkoutInput): Promise<Workout | null> {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.query<ResultSetHeader>(
        `UPDATE workouts SET workout_date = ?, duration_seconds = ?, comments = ? WHERE id = ? AND user_id = ?`,
        [input.workoutDate, input.durationSeconds, input.comments, workoutId, userId],
      );
      if (result.affectedRows === 0) {
        await connection.rollback();
        return null;
      }

      await connection.query('DELETE FROM workout_exercises WHERE workout_id = ?', [workoutId]);
      await this.insertExercises(connection, userId, workoutId, input.exercises);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    return this.findById(userId, workoutId);
  }

  private async insertExercises(
    connection: PoolConnection,
    userId: string,
    workoutId: string,
    exercises: CreateWorkoutExerciseInput[],
  ): Promise<void> {
    const perSet = await this.hasSetWeightsColumn(connection);
    // Refuse rather than report as saved something that would be dropped.
    if (!perSet && exercises.some((exercise) => exercise.setWeights)) {
      throw new DomainError('Todavía no se puede guardar un peso distinto por serie: falta aplicar la migración 041.');
    }
    for (const [index, exercise] of exercises.entries()) {
      const identity = await resolveExerciseIdentity(connection, userId, exercise);
      await connection.query(
        `INSERT INTO workout_exercises (id, workout_id, name, weight, is_bodyweight, sets, reps, sort_order, exercise_id${perSet ? ', set_weights' : ''})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?${perSet ? ', ?' : ''})`,
        [
          randomUUID(),
          workoutId,
          identity.name,
          exercise.weight,
          exercise.isBodyweight,
          exercise.sets,
          JSON.stringify(exercise.reps),
          index,
          identity.id,
          ...(perSet ? [exercise.setWeights ? JSON.stringify(exercise.setWeights) : null] : []),
        ],
      );
    }
  }

  private async hasSetWeightsColumn(db: Pool | PoolConnection): Promise<boolean> {
    if (!this.setWeightsColumn) {
      const [rows] = await db.query<RowDataPacket[]>("SHOW COLUMNS FROM workout_exercises LIKE 'set_weights'");
      this.setWeightsColumn = rows.length > 0;
    }
    return this.setWeightsColumn;
  }

  private async setWeightsSelect(): Promise<string> {
    return (await this.hasSetWeightsColumn(this.pool)) ? 'we.set_weights' : 'NULL AS set_weights';
  }

  async findByUserAndDateRange(userId: string, from: string, to: string): Promise<Workout[]> {
    const [rows] = await this.pool.query<WorkoutRow[]>(
      `SELECT id, user_id, workout_date, source_routine_id, duration_seconds, comments FROM workouts
       WHERE user_id = ? AND workout_date BETWEEN ? AND ?
       ORDER BY workout_date DESC, created_at DESC`,
      [userId, from, to],
    );
    return this.hydrate(rows);
  }

  async findRecentByUser(userId: string, limit: number): Promise<Workout[]> {
    const [rows] = await this.pool.query<WorkoutRow[]>(
      `SELECT id, user_id, workout_date, source_routine_id, duration_seconds, comments FROM workouts
       WHERE user_id = ?
       ORDER BY workout_date DESC, created_at DESC
       LIMIT ?`,
      [userId, limit],
    );
    return this.hydrate(rows);
  }

  async delete(userId: string, workoutId: string): Promise<void> {
    await this.pool.query('DELETE FROM workouts WHERE id = ? AND user_id = ?', [workoutId, userId]);
  }

  async findDistinctDatesByUserInRange(userId: string, from: string, to: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT DISTINCT workout_date FROM workouts WHERE user_id = ? AND workout_date BETWEEN ? AND ?`,
      [userId, from, to],
    );
    return rows.map((row) => row.workout_date as string);
  }

  async findDistinctExerciseNames(userId: string, limit: number): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT COALESCE(ec.name, we.name) AS name, MAX(w.workout_date) AS last_date
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       LEFT JOIN exercise_catalog ec ON ec.id = we.exercise_id
       WHERE w.user_id = ?
       GROUP BY COALESCE(ec.name, we.name)
       ORDER BY last_date DESC
       LIMIT ?`,
      [userId, limit],
    );
    return rows.map((row) => row.name as string);
  }

  async findExerciseHistory(userId: string, exerciseName: string, limit: number): Promise<ExercisePerformancePoint[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT w.workout_date AS workout_date, w.source_routine_id AS source_routine_id, we.weight AS weight, we.reps AS reps
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       LEFT JOIN exercise_catalog ec ON ec.id = we.exercise_id
       WHERE w.user_id = ? AND COALESCE(ec.name, we.name) = ?
       ORDER BY w.workout_date DESC, w.created_at DESC
       LIMIT ?`,
      [userId, exerciseName, limit],
    );
    return rows.reverse().map((row) => ({
      workoutDate: row.workout_date as string,
      sourceRoutineId: row.source_routine_id as string | null,
      weight: row.weight === null ? null : Number(row.weight),
      totalReps: parseReps(row.reps as string | number[]).reduce((sum, r) => sum + r, 0),
    }));
  }

  async findExerciseEntries(userId: string): Promise<ExerciseSessionEntry[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT we.exercise_id, COALESCE(ec.name, we.name) AS name, w.workout_date, we.weight, we.is_bodyweight, we.sets, we.reps,
         ${await this.setWeightsSelect()}
       FROM workout_exercises we
       JOIN workouts w ON w.id = we.workout_id
       LEFT JOIN exercise_catalog ec ON ec.id = we.exercise_id
       WHERE w.user_id = ?
       ORDER BY w.workout_date DESC, w.created_at DESC, w.id, we.sort_order ASC`,
      [userId],
    );
    return rows.map((row) => {
      const weight = row.weight === null ? null : Number(row.weight);
      const reps = parseReps(row.reps as string | number[]);
      return {
        exerciseId: row.exercise_id as string | null,
        name: row.name as string,
        workoutDate: row.workout_date as string,
        weight,
        isBodyweight: Boolean(row.is_bodyweight),
        sets: row.sets as number,
        reps,
        setWeights: expandSetWeights(weight, parseSetWeights(row.set_weights as string | null), reps),
      };
    });
  }

  private async findById(userId: string, workoutId: string): Promise<Workout | null> {
    const [rows] = await this.pool.query<WorkoutRow[]>(
      'SELECT id, user_id, workout_date, source_routine_id, duration_seconds, comments FROM workouts WHERE id = ? AND user_id = ? LIMIT 1',
      [workoutId, userId],
    );
    const [row] = rows;
    if (!row) return null;
    const [hydrated] = await this.hydrate([row]);
    return hydrated ?? null;
  }

  private async hydrate(rows: WorkoutRow[]): Promise<Workout[]> {
    if (rows.length === 0) return [];
    const workoutIds = rows.map((row) => row.id);
    const [exerciseRows] = await this.pool.query<WorkoutExerciseRow[]>(
      `SELECT we.id, we.workout_id, COALESCE(ec.name, we.name) AS name, we.exercise_id, we.weight, we.is_bodyweight, we.sets, we.reps, we.sort_order,
         ${await this.setWeightsSelect()}
       FROM workout_exercises we
       LEFT JOIN exercise_catalog ec ON ec.id = we.exercise_id
       WHERE workout_id IN (?)
       ORDER BY workout_id, sort_order ASC`,
      [workoutIds],
    );
    const exercisesByWorkout = new Map<string, WorkoutExercise[]>();
    for (const row of exerciseRows) {
      const list = exercisesByWorkout.get(row.workout_id) ?? [];
      list.push(
        WorkoutExercise.fromPersistence({
          id: row.id,
          workoutId: row.workout_id,
          name: row.name,
          exerciseId: row.exercise_id,
          weight: row.weight === null ? null : Number(row.weight),
          isBodyweight: Boolean(row.is_bodyweight),
          sets: row.sets,
          reps: parseReps(row.reps),
          setWeights: parseSetWeights(row.set_weights),
          sortOrder: row.sort_order,
        }),
      );
      exercisesByWorkout.set(row.workout_id, list);
    }

    return rows.map((row) =>
      Workout.fromPersistence({
        id: row.id,
        userId: row.user_id,
        workoutDate: row.workout_date,
        sourceRoutineId: row.source_routine_id,
        durationSeconds: row.duration_seconds,
        comments: row.comments,
        exercises: exercisesByWorkout.get(row.id) ?? [],
      }),
    );
  }
}
