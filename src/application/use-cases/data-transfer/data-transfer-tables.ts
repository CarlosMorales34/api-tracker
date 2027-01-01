import { EXPENSE_FREQUENCIES } from '../../../shared/utils/scheduled-expense';
import { MUSCLE_GROUPS } from '../../../shared/utils/muscle-groups';
import { RowScope } from '../../../domain/repositories/data-transfer.repository';

// The whitelist of what an export holds and an import may write. A table or
// column that is not here never reaches the database from a file.

export type ColumnType =
  | { type: 'id' }
  | { type: 'string'; max: number }
  | { type: 'text' }
  | { type: 'int'; min: number; max: number }
  | { type: 'bool' }
  | { type: 'decimal'; precision: number; scale: number }
  | { type: 'double' }
  | { type: 'date' }
  | { type: 'datetime' }
  | { type: 'time' }
  | { type: 'enum'; values: string[] }
  | { type: 'json'; shape: 'reps' | 'weights' | 'weekdays' | 'object' }
  | { type: 'weekdayList' };

export type Column = ColumnType & {
  // Holds NULL.
  nullable?: boolean;
  // Has a database default: may be missing from a row.
  optional?: boolean;
  // The table whose `id` this points to. It must be the user's own row.
  ref?: string;
  // Not a foreign key: it may point to a record that no longer exists.
  soft?: boolean;
};

export interface TableSpec {
  name: string;
  columns: Record<string, Column>;
  // Owned through the parent this column points to; otherwise by `user_id`.
  through?: string;
  // Other sets of columns that are unique per user. [] = one row per user.
  keys?: string[][];
  // Part of the row this column points to: written only together with it, so an
  // existing workout or day is never added to.
  partOf?: string;
  // Only one row per user may have this column on.
  singleActive?: string;
}

// Never exported nor imported.
export const EXCLUDED_TABLES: Record<string, string> = {
  users: 'the account and its credentials',
  idempotency_keys: 'request cache, holds response bodies and keys',
  activity_timers: 'running stopwatch, only meaningful while it runs',
};
export const EXCLUDED_COLUMNS: string[] = [];

const id: Column = { type: 'id' };
const ref = (table: string, more: { nullable?: boolean; soft?: boolean } = {}): Column => ({ type: 'id', ref: table, ...more });
const optionalRef = (table: string): Column => ref(table, { nullable: true });
const str = (max: number): Column => ({ type: 'string', max });
const text: Column = { type: 'text' };
const int: Column = { type: 'int', min: -2147483648, max: 2147483647 };
const tinyint: Column = { type: 'int', min: -128, max: 127 };
const smallint: Column = { type: 'int', min: -32768, max: 32767 };
const usmallint: Column = { type: 'int', min: 0, max: 65535 };
const utinyint: Column = { type: 'int', min: 0, max: 255 };
const uint: Column = { type: 'int', min: 0, max: 4294967295 };
const bool: Column = { type: 'bool' };
const decimal = (precision: number, scale: number): Column => ({ type: 'decimal', precision, scale });
const money = decimal(12, 2);
const smallMoney = decimal(10, 2);
const date: Column = { type: 'date' };
const datetime: Column = { type: 'datetime' };
const time: Column = { type: 'time' };
const oneOf = (...values: string[]): Column => ({ type: 'enum', values });
const json = (shape: 'reps' | 'weights' | 'weekdays' | 'object'): Column => ({ type: 'json', shape });

const nullable = (column: Column): Column => ({ ...column, nullable: true });
const optional = (column: Column): Column => ({ ...column, optional: true });
const sortOrder = optional(int);
const createdAt = optional(datetime);
const timestamps = { created_at: createdAt, updated_at: createdAt };

// In write order: a table comes after every table it points to.
export const DATA_TABLES: TableSpec[] = [
  { name: 'user_module_settings', keys: [[]], columns: { has_activities: optional(bool), has_finance: optional(bool), has_health: optional(bool), updated_at: createdAt } },
  { name: 'user_productivity_settings', keys: [[]], columns: { weekly_target_hours: optional(decimal(6, 2)), updated_at: createdAt } },
  { name: 'user_suggestion_settings', keys: [[]], columns: { suggestions_enabled: optional(bool), updated_at: createdAt } },
  { name: 'user_training_settings', keys: [[]], columns: { rest_weekdays: nullable(json('weekdays')), updated_at: createdAt } },
  { name: 'user_weight_settings', keys: [[]], columns: { goal_kg: optional(decimal(5, 2)), goal_direction: optional(oneOf('lose', 'gain')), updated_at: createdAt } },
  {
    name: 'user_finance_settings',
    keys: [[]],
    columns: { debt_total: optional(smallMoney), currency: optional(str(3)), week1_anchor_date: nullable(date), wallet_balance: optional(money), updated_at: createdAt },
  },

  // Activities
  { name: 'activity_categories', columns: { id, name: str(120), color: str(7), sort_order: sortOrder, created_at: createdAt } },
  { name: 'activities', through: 'category_id', columns: { id, category_id: ref('activity_categories'), name: str(150), sort_order: sortOrder, created_at: createdAt } },
  {
    name: 'activity_goals',
    through: 'activity_id',
    keys: [['activity_id']],
    columns: { activity_id: ref('activities'), weekly_hours: decimal(5, 2), rest_days: optional({ type: 'weekdayList' }), ...timestamps },
  },
  {
    name: 'fixed_routines',
    columns: {
      id,
      name: str(150),
      icon: optional(str(30)),
      type: optional(oneOf('single', 'range')),
      weekdays: nullable(json('weekdays')),
      start_date: nullable(date),
      end_date: nullable(date),
      is_sleep: optional(bool),
      linked_activity_id: optionalRef('activities'),
      sort_order: sortOrder,
      created_at: createdAt,
    },
  },
  {
    name: 'activity_logs',
    through: 'activity_id',
    keys: [['activity_id', 'log_date']],
    columns: { id, activity_id: ref('activities'), log_date: date, hours: decimal(5, 2), note: nullable(str(280)), ...timestamps },
  },
  {
    name: 'activity_log_times',
    through: 'activity_log_id',
    partOf: 'activity_log_id',
    columns: {
      id,
      activity_log_id: ref('activity_logs'),
      start_time: time,
      end_time: time,
      sort_order: sortOrder,
      source: optional(oneOf('manual', 'routine')),
      source_routine_id: optionalRef('fixed_routines'),
    },
  },
  { name: 'routine_logs', through: 'routine_id', keys: [['routine_id', 'log_date']], columns: { id, routine_id: ref('fixed_routines'), log_date: date, created_at: createdAt } },
  {
    name: 'routine_log_times',
    through: 'routine_log_id',
    partOf: 'routine_log_id',
    columns: { id, routine_log_id: ref('routine_logs'), start_time: time, end_time: nullable(time), sort_order: sortOrder },
  },
  { name: 'daily_feedback', keys: [['log_date']], columns: { id, log_date: date, note: text, ...timestamps } },
  {
    name: 'activity_suggestions',
    columns: {
      id,
      suggestion_type: oneOf(
        'create_routine',
        'update_routine',
        'fill_activity_fields',
        'suggest_category',
        'suggest_activity_name',
        'suggest_duration',
        'suggest_schedule',
        'suggest_next_occurrence',
      ),
      activity_id: optionalRef('activities'),
      category_id: optionalRef('activity_categories'),
      routine_id: optionalRef('fixed_routines'),
      suggested_activity_name: nullable(str(150)),
      suggested_category_id: optionalRef('activity_categories'),
      suggested_days: nullable(json('weekdays')),
      suggested_start_time: nullable(time),
      suggested_end_time: nullable(time),
      suggested_duration_minutes: nullable(usmallint),
      suggested_start_date: nullable(date),
      suggested_end_date: nullable(date),
      confidence: decimal(4, 3),
      sample_count: usmallint,
      distinct_weeks: usmallint,
      reason: str(500),
      status: optional(oneOf('pending', 'accepted', 'accepted_with_changes', 'dismissed', 'expired')),
      ...timestamps,
      expires_at: nullable(datetime),
    },
  },
  {
    name: 'suggestion_feedback',
    columns: {
      id,
      suggestion_id: ref('activity_suggestions'),
      action: oneOf('accepted', 'accepted_with_changes', 'dismissed', 'ignored', 'expired'),
      original_values: json('object'),
      final_values: nullable(json('object')),
      created_at: createdAt,
    },
  },

  // Money
  { name: 'expense_categories', keys: [['name']], columns: { id, name: str(60), ...timestamps } },
  {
    name: 'daily_expenses',
    columns: { id, name: str(150), amount: smallMoney, expense_date: date, ...timestamps, category_id: optionalRef('expense_categories') },
  },
  {
    name: 'finance_entries',
    columns: {
      id,
      type: oneOf('income', 'expense'),
      name: str(150),
      amount: smallMoney,
      recurrence: optional(oneOf('unique', 'weekly', 'biweekly', 'monthly', 'yearly', 'semimonthly')),
      currency: nullable(str(3)),
      week_start_date: date,
      ...timestamps,
    },
  },
  {
    name: 'finance_income_confirmations',
    keys: [['series_key', 'occurrence_date'], ['entry_id']],
    columns: { series_key: str(150), occurrence_date: date, entry_id: ref('finance_entries'), created_at: createdAt },
  },
  {
    name: 'finance_income_dismissals',
    keys: [['series_key', 'occurrence_date', 'scope']],
    columns: { series_key: str(150), occurrence_date: date, scope: oneOf('occurrence', 'series'), created_at: createdAt },
  },
  { name: 'finance_debt_payments', columns: { id, week_start_date: date, amount: smallMoney, interest_amount: optional(money), created_at: createdAt } },
  {
    name: 'finance_debts',
    columns: { id, name: str(100), amount: money, annual_rate: nullable(decimal(5, 2)), monthly_payment: nullable(smallMoney), ...timestamps },
  },
  {
    name: 'finance_debt_records',
    columns: { id, debt_id: ref('finance_debts'), paid_on: date, amount: smallMoney, interest_amount: optional(money), created_at: createdAt },
  },
  { name: 'finance_savings_log', columns: { id, week_start_date: date, amount: smallMoney, created_at: createdAt } },
  { name: 'finance_annual_income', keys: [['year']], columns: { id, year: int, amount: money, ...timestamps } },
  { name: 'monthly_budgets', keys: [['year', 'month']], columns: { id, year: usmallint, month: utinyint, amount: money, currency: optional(str(3)), ...timestamps } },
  {
    name: 'fixed_monthly_expenses',
    columns: {
      id,
      name: str(150),
      amount: smallMoney,
      day_of_month: nullable(tinyint),
      description: nullable(str(280)),
      ...timestamps,
      frequency: optional(oneOf(...EXPENSE_FREQUENCIES)),
      start_date: nullable(date),
      end_date: nullable(date),
      charge_mode: optional(oneOf('auto', 'manual')),
      manual_since: nullable(date),
    },
  },
  {
    name: 'fixed_expense_charges',
    through: 'fixed_expense_id',
    keys: [['fixed_expense_id', 'charge_date']],
    columns: { id, fixed_expense_id: ref('fixed_monthly_expenses'), charge_date: date, amount: money, created_at: createdAt },
  },
  {
    name: 'credit_cards',
    columns: { id, name: str(150), credit_limit: money, due_day: tinyint, amount_owed: optional(money), ...timestamps, cut_off_day: nullable(tinyint) },
  },
  {
    name: 'credit_card_installments',
    columns: {
      id,
      card_id: ref('credit_cards'),
      name: str(150),
      total_amount: money,
      months: smallint,
      paid_count: optional(smallint),
      purchase_date: date,
      first_due_date: date,
      added_to_balance: optional(bool),
      created_at: createdAt,
    },
  },
  {
    name: 'finance_adjustments',
    columns: {
      id,
      target: oneOf('wallet', 'credit_card'),
      target_id: ref('credit_cards', { nullable: true, soft: true }),
      previous_amount: money,
      new_amount: money,
      difference: money,
      reason: nullable(str(280)),
      created_at: createdAt,
    },
  },

  // Health and body
  {
    name: 'body_goals',
    singleActive: 'is_active',
    columns: {
      id,
      goal_type: oneOf('lose', 'gain', 'maintain', 'recomp'),
      start_weight_kg: decimal(5, 2),
      target_weight_kg: nullable(decimal(5, 2)),
      start_date: date,
      target_date: nullable(date),
      is_active: optional(bool),
      ...timestamps,
    },
  },
  {
    name: 'body_measurements',
    columns: {
      id,
      measured_at: datetime,
      weight_kg: nullable(decimal(5, 2)),
      body_fat_percentage: nullable(decimal(4, 1)),
      waist_cm: nullable(decimal(5, 1)),
      chest_cm: nullable(decimal(5, 1)),
      hips_cm: nullable(decimal(5, 1)),
      notes: nullable(text),
      source: optional(oneOf('manual')),
      ...timestamps,
    },
  },
  {
    name: 'weight_entries',
    keys: [['year', 'month']],
    columns: { id, year: usmallint, month: utinyint, value: nullable(decimal(5, 2)), note: nullable(text), ...timestamps },
  },
  { name: 'metrics', columns: { id, name: str(120), unit: str(20), created_at: createdAt } },
  { name: 'metric_entries', through: 'metric_id', columns: { id, metric_id: ref('metrics'), value: { type: 'double' }, note: nullable(str(280)), recorded_at: datetime } },

  // Training
  { name: 'exercise_catalog', keys: [['normalized_name']], columns: { id, name: str(255), normalized_name: str(255), created_at: createdAt, muscle_group: nullable(oneOf(...MUSCLE_GROUPS)) } },
  { name: 'exercise_aliases', keys: [['normalized_name']], columns: { normalized_name: str(255), exercise_id: ref('exercise_catalog') } },
  {
    name: 'workout_routines',
    columns: { id, name: str(150), weekday: nullable(utinyint), ...timestamps, weekdays: nullable(json('weekdays')) },
  },
  {
    name: 'workout_routine_exercises',
    through: 'routine_id',
    partOf: 'routine_id',
    columns: {
      id,
      routine_id: ref('workout_routines'),
      name: str(255),
      target_sets: optional(usmallint),
      target_reps: optional(usmallint),
      suggested_weight: nullable(decimal(6, 2)),
      is_bodyweight: optional(bool),
      sort_order: optional(usmallint),
      exercise_id: optionalRef('exercise_catalog'),
      superset_with_next: optional(bool),
    },
  },
  {
    name: 'workouts',
    columns: {
      id,
      workout_date: date,
      source_routine_id: optionalRef('workout_routines'),
      duration_seconds: optional(uint),
      comments: nullable(text),
      ...timestamps,
    },
  },
  {
    name: 'workout_exercises',
    through: 'workout_id',
    partOf: 'workout_id',
    columns: {
      id,
      workout_id: ref('workouts'),
      name: str(255),
      weight: nullable(decimal(6, 2)),
      is_bodyweight: optional(bool),
      sets: optional(usmallint),
      reps: json('reps'),
      set_weights: nullable(json('weights')),
      sort_order: optional(usmallint),
      exercise_id: optionalRef('exercise_catalog'),
    },
  },

  // Weekly log
  { name: 'annual_counters', columns: { id, name: str(150), year: usmallint, value: optional(int), ...timestamps } },
  { name: 'week_notes', keys: [['year', 'week_number']], columns: { id, year: usmallint, week_number: utinyint, notes: text, ...timestamps } },
];

export function tableSpec(name: string): TableSpec | undefined {
  return DATA_TABLES.find((table) => table.name === name);
}

export function scopeOf(spec: TableSpec): RowScope {
  if (!spec.through) return { table: spec.name };
  const parent = tableSpec(spec.columns[spec.through]!.ref!)!;
  return { table: spec.name, parent: { ...scopeOf(parent), column: spec.through } };
}

// Columns read as text so money, dates and JSON come back exactly as stored.
const TEXT_TYPES = new Set(['decimal', 'date', 'datetime', 'time', 'json']);
export const isTextColumn = (column: Column): boolean => TEXT_TYPES.has(column.type);
