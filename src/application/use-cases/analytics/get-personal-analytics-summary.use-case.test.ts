import { describe, expect, it } from 'vitest';
import { PersonalAnalyticsRepository, AnalyticsRoutineTimeEntry, AnalyticsActivityTimeEntry } from '../../../domain/repositories/personal-analytics.repository';
import { ActivityGoal } from '../../../domain/entities/activity-goal.entity';
import { ActivityGoalRepository } from '../../../domain/repositories/activity-goal.repository';
import { ActivityLogRepository } from '../../../domain/repositories/activity-log.repository';
import { UserTrainingSettingsRepository } from '../../../domain/repositories/user-training-settings.repository';
import { GetPersonalAnalyticsSummaryUseCase } from './get-personal-analytics-summary.use-case';

const routine = (logDate: string, startTime: string, endTime: string, isSleep = true): AnalyticsRoutineTimeEntry => ({
  routineId: isSleep ? 'sleep' : 'work', routineName: isSleep ? 'Dormir' : 'Trabajo', isSleep, logDate, startTime, endTime,
});
const activity = (logDate: string, startTime: string, endTime: string, activityName = 'Programacion'): AnalyticsActivityTimeEntry => ({
  categoryId: 'category', categoryName: 'Crecimiento', categoryColor: '#ffffff', activityId: activityName,
  activityName, logDate, startTime, endTime, source: 'manual', sourceRoutineId: null, sourceRoutineName: null,
});
function repository(overrides: Partial<PersonalAnalyticsRepository> = {}): PersonalAnalyticsRepository {
  return {
    findDailyActivityHours: async () => [],
    findMuscleSets: async () => null, findIncomeCurrencies: async () => [],
    findRoutineTimes: async () => [], findActivityTimes: async () => [], findCategoryTotals: async () => [],
    findActivityTotals: async () => [], findWorkoutSessions: async () => [], findExerciseTotals: async () => [],
    findBodyMeasurements: async () => [], findActiveBodyGoal: async () => null, ...overrides,
  };
}

// The goal sources only offer their read methods: a write would fail the test (analytics is read-only).
interface GoalSources {
  goals?: ActivityGoal[] | null;
  logs?: { activityId: string; logDate: string; hours: number }[];
  restWeekdays?: number[] | null;
  money?: (date: string) => unknown;
}
function analytics(analyticsRepository: PersonalAnalyticsRepository, sources: GoalSources = {}) {
  return new GetPersonalAnalyticsSummaryUseCase(
    analyticsRepository,
    { findByUserId: async () => (sources.goals === undefined ? [] : sources.goals) } as unknown as ActivityGoalRepository,
    {
      findByUserAndDateRange: async (_user: string, from: string, to: string) => (sources.logs ?? [])
        .filter((log) => log.logDate >= from && log.logDate <= to)
        .map((log) => ({ id: `${log.activityId}-${log.logDate}`, note: null, ...log })),
    } as unknown as ActivityLogRepository,
    {
      find: async () => (sources.restWeekdays ? { restWeekdays: sources.restWeekdays } : null),
    } as unknown as UserTrainingSettingsRepository,
    { execute: async (_user: string, date: string) => (sources.money?.(date) ?? null) as never },
  );
}
const session = (workoutDate: string, durationMinutes = 60, workoutId = workoutDate) =>
  ({ workoutId, workoutDate, durationMinutes, exerciseCount: 0, totalSets: 0, totalReps: 0, totalVolume: 0 });
const within = <T>(entries: T[], dateOf: (entry: T) => string) => async (_user: string, from: string, to: string) =>
  entries.filter((entry) => dateOf(entry) >= from && dateOf(entry) <= to);
// 2026-12-22 to 2026-12-28; the previous 7 days are 2026-12-15 to 2026-12-21.
const week = { from: '2026-12-22', to: '2026-12-28' };

describe('personal analytics evidence', () => {
  it('separates secondary sleep, handles midnight and leaves unobserved dates unknown', async () => {
    const service = analytics(repository({
      findRoutineTimes: async (_user, from) => from === '2026-10-01' ? [
        routine('2026-10-01', '23:30', '07:30'), routine('2026-10-02', '00:30', '06:00'),
        routine('2026-10-02', '11:00', '13:00'),
      ] : [],
    }));
    const result = await service.execute('user', { from: '2026-10-01', to: '2026-10-03' });
    expect(result.sleep).toMatchObject({ days: 2, samples: 2, medianBedtime: '00:00', secondaryHours: 2, secondarySamples: 1, shortSleepDays: 1 });
    expect(result.timeline[1]?.sleepHours).toBe(5.5);
    expect(result.timeline[2]).toMatchObject({ sleepHours: null, workHours: null, activityHours: null, workoutMinutes: null });
    expect(result.comparison.sleepChangeHours).toBeNull();
  });

  it('counts a linked routine once, unions overlapping time and measures the actual daily span', async () => {
    const service = analytics(repository({
      findRoutineTimes: async (_user, from) => from === '2026-10-01' ? [routine('2026-10-01', '08:00', '13:00', false)] : [],
      findActivityTimes: async () => [activity('2026-10-01', '08:00', '13:00'), activity('2026-10-01', '16:00', '19:00'), activity('2026-10-01', '17:00', '18:00', 'Musica')],
    }));
    const result = await service.execute('user', { from: '2026-10-01', to: '2026-10-02' });
    expect(result.work).toMatchObject({ days: 1, samples: 2, totalHours: 8, medianStartTime: '08:00', medianEndTime: '19:00', multiBlockDays: 1 });
    expect(result.work.weekdayAverages[0]).toMatchObject({ averageHours: 8, samples: 1 });
    expect(result.timeline[0]).toMatchObject({ workHours: 8, activityHours: 8 });
    expect(result.dataQuality.warnings.some((warning) => warning.id === 'overlapping-activities')).toBe(true);
  });

  it('counts training dates rather than duplicate sessions, excludes missing duration, and does not infer a weight trend from two points', async () => {
    const session = (workoutId: string, durationMinutes: number) => ({ workoutId, workoutDate: '2026-10-01', durationMinutes, exerciseCount: 0, totalSets: 0, totalReps: 0, totalVolume: 0 });
    const service = analytics(repository({
      findWorkoutSessions: async () => [session('one', 60), session('two', 0)],
      findBodyMeasurements: async () => [
        { measuredAt: '2026-09-01', weightKg: 60, bodyFatPercentage: null, waistCm: null },
        { measuredAt: '2026-10-01', weightKg: 61, bodyFatPercentage: null, waistCm: null },
      ],
      findActiveBodyGoal: async () => ({ goalType: 'gain', startWeightKg: 60, targetWeightKg: 70, startDate: '2026-01-01', targetDate: null }),
    }));
    const result = await service.execute('user', { from: '2026-10-01', to: '2026-10-07' });
    expect(result.training).toMatchObject({ sessions: 2, activeDays: 1, sessionsPerWeek: 1, averageMinutes: 60 });
    expect(result.body).toMatchObject({ deltaVsPreviousKg: 1, trendVsGoal: null, measurementAgeDays: 6 });
    expect(result.training.weeklyDays.every((week) => !week.complete)).toBe(true);
  });
});

describe('comparison with the previous period', () => {
  const nights = (dates: string[], end: string) => dates.map((date) => routine(date, '00:00', end));
  const shifts = (dates: string[], end: string) => dates.map((date) => routine(date, '09:00', end, false));
  const current = ['2026-12-26', '2026-12-27', '2026-12-28'];
  const previous = ['2026-12-19', '2026-12-20', '2026-12-21'];
  const source = () => repository({
    findRoutineTimes: within([...nights(previous, '08:00'), ...nights(current, '07:00'), ...shifts(previous, '13:00'), ...shifts(current, '15:00')], (entry) => entry.logDate),
    findDailyActivityHours: within([
      ...previous.map((logDate) => ({ logDate, totalHours: 2 })),
      ...current.map((logDate) => ({ logDate, totalHours: 2.5 })),
    ], (entry) => entry.logDate),
  });

  it('needs 3 recorded dates per period for 7 days', async () => {
    const result = await analytics(source()).execute('user', week);
    expect(result.comparison).toMatchObject({
      from: '2026-12-15', to: '2026-12-21', minSamples: 3, sleepChangeHours: -1,
      workDays: 3, workAverageDayHours: 4, workChangeHours: 2,
      activityDays: 3, activityAverageDayHours: 2, activityChangeHours: 0.5,
    });
    expect(result.activities).toMatchObject({ recordedDays: 3, averageDayHours: 2.5 });
  });

  it('needs 7 recorded dates per period for longer ranges', async () => {
    // 2026-11-29 to 2026-12-28, with the earlier dates moved into the previous 30 days.
    const shifted = repository({
      findRoutineTimes: async (_user, from) => from === '2026-11-29' ? [...nights(current, '07:00'), ...shifts(current, '15:00')] : [...nights(previous, '08:00'), ...shifts(previous, '13:00')],
      findDailyActivityHours: async () => current.map((logDate) => ({ logDate, totalHours: 2 })),
    });
    const result = await analytics(shifted).execute('user', { from: '2026-11-29', to: '2026-12-28' });
    expect(result.comparison).toMatchObject({ minSamples: 7, sleepChangeHours: null, workChangeHours: null, activityChangeHours: null });
  });

  it('compares training days only when both periods have a workout', async () => {
    const compare = async (dates: string[]) => (await analytics(repository({
      findWorkoutSessions: within(dates.map((date) => session(date)), (entry) => entry.workoutDate),
    })).execute('user', week)).comparison;

    expect(await compare(['2026-12-16', '2026-12-23', '2026-12-25'])).toMatchObject({ trainingDays: 1, trainingDaysChange: 1 });
    expect(await compare(['2026-12-23'])).toMatchObject({ trainingDays: 0, trainingDaysChange: null });
    expect(await compare(['2026-12-16'])).toMatchObject({ trainingDays: 1, trainingDaysChange: null });
  });

  it('compares the last weigh-in of each period, and not one older than the previous period', async () => {
    const compare = async (points: [string, number][]) => (await analytics(repository({
      findBodyMeasurements: async () => points.map(([measuredAt, weightKg]) => ({ measuredAt, weightKg, bodyFatPercentage: null, waistCm: null })),
    })).execute('user', week)).comparison;

    expect(await compare([['2026-12-16', 73], ['2026-12-20', 72], ['2026-12-23', 71], ['2026-12-27', 71.4]])).toMatchObject({ weightKg: 72, weightChangeKg: -0.6 });
    expect(await compare([['2026-12-01', 72], ['2026-12-27', 71]])).toMatchObject({ weightKg: null, weightChangeKg: null });
    expect(await compare([['2026-12-20', 72]])).toMatchObject({ weightKg: 72, weightChangeKg: null });
  });
});

describe('timeline and training weeks', () => {
  it('groups training weeks Saturday to Friday', async () => {
    const result = await analytics(repository({
      findWorkoutSessions: within(['2026-12-19', '2026-12-25', '2026-12-26'].map((date) => session(date)), (entry) => entry.workoutDate),
    })).execute('user', { from: '2026-12-19', to: '2026-12-28' });

    expect(result.training.weeklyDays).toEqual([
      { week: '2026-12-19', days: 2, complete: true },
      { week: '2026-12-26', days: 1, complete: false },
    ]);
  });

  it('tells a workout without a duration from no workout, and keeps labeled hours per date', async () => {
    const result = await analytics(repository({
      findWorkoutSessions: within([session('2026-12-26', 0), session('2026-12-27', 40), session('2026-12-27', 0, 'second')], (entry) => entry.workoutDate),
      findDailyActivityHours: within([{ logDate: '2026-12-27', totalHours: 3.5 }], (entry) => entry.logDate),
    })).execute('user', { from: '2026-12-26', to: '2026-12-28' });

    expect(result.timeline.map((day) => [day.workoutSessions, day.workoutMinutes, day.labeledHours])).toEqual([
      [1, null, null], [2, 40, 3.5], [null, null, null],
    ]);
  });
});

describe('goals of the current week', () => {
  const totals = [{ categoryId: 'category', categoryName: 'Crecimiento', activityId: 'reading', activityName: 'Lectura', totalHours: 0, activeDays: 0 }];
  const goals = [{ activityId: 'reading', weeklyHours: 5, restDays: [0] }];

  it('lists each activity goal with the hours logged in the week of the last date, Saturday to Friday', async () => {
    const result = await analytics(repository({ findActivityTotals: async () => totals }), {
      goals,
      logs: [
        { activityId: 'reading', logDate: '2026-12-25', hours: 9 },
        { activityId: 'reading', logDate: '2026-12-26', hours: 1.5 },
        { activityId: 'other', logDate: '2026-12-27', hours: 2 },
      ],
    }).execute('user', week);

    expect(result.goals.week).toEqual({ from: '2026-12-26', to: '2027-01-01' });
    expect(result.goals.activities).toEqual([
      { activityId: 'reading', name: 'Lectura', weeklyHours: 5, restDays: [0], days: [{ date: '2026-12-26', hours: 1.5 }] },
    ]);
  });

  it('has no activity goals while goals cannot be stored', async () => {
    const result = await analytics(repository(), { goals: null }).execute('user', week);
    expect(result.goals.activities).toEqual([]);
  });

  it('sets the training goal to 7 minus the configured rest weekdays, counting dates of the week', async () => {
    const source = repository({
      findWorkoutSessions: within([session('2026-12-25'), session('2026-12-26'), session('2026-12-26', 30, 'second'), session('2026-12-28')], (entry) => entry.workoutDate),
    });
    const result = await analytics(source, { restWeekdays: [0, 3] }).execute('user', week);

    expect(result.goals.training).toEqual({ targetDays: 5, restWeekdays: [0, 3], dates: ['2026-12-26', '2026-12-28'] });
  });

  it('has no training goal without configured rest weekdays, or with every day off', async () => {
    for (const restWeekdays of [null, [], [0, 1, 2, 3, 4, 5, 6]]) {
      const result = await analytics(repository(), { restWeekdays }).execute('user', week);
      expect(result.goals.training).toBeNull();
    }
  });
});

describe('money of the month', () => {
  it('adds the money of the month of the last date of the range', async () => {
    const result = await analytics(repository(), { money: (date) => ({ asked: date }) }).execute('user', week);
    expect(result.money).toEqual({ asked: '2026-12-28' });
  });
});

describe('sets per muscle group', () => {
  const sets = (workoutDate: string, muscleGroup: string | null, count: number) => ({ workoutDate, muscleGroup, sets: count }) as never;

  it('adds the sets of each muscle group per Saturday-to-Friday week, unclassified last', async () => {
    const result = await analytics(repository({
      findMuscleSets: async () => [
        sets('2026-12-19', null, 2), sets('2026-12-19', 'Pecho', 3), sets('2026-12-25', 'Pecho', 4),
        sets('2026-12-26', 'Core', 1), sets('2026-12-26', 'Espalda', 5),
      ],
    })).execute('user', { from: '2026-12-19', to: '2026-12-28' });

    expect(result.training.muscleSets).toEqual([
      { week: '2026-12-19', complete: true, groups: [{ group: 'Pecho', sets: 7 }, { group: null, sets: 2 }] },
      { week: '2026-12-26', complete: false, groups: [{ group: 'Espalda', sets: 5 }, { group: 'Core', sets: 1 }] },
    ]);
  });

  it('has no muscle sets while exercises cannot be classified', async () => {
    const result = await analytics(repository()).execute('user', week);
    expect(result.training.muscleSets).toBeNull();
  });
});

describe('activity averages', () => {
  const totals = (activeDays: number) => repository({
    findCategoryTotals: async () => [{ categoryId: 'c', categoryName: 'Crecimiento', categoryColor: '#fff', totalHours: 6, activeDays }],
    findActivityTotals: async () => [{ categoryId: 'c', categoryName: 'Crecimiento', activityId: 'a', activityName: 'Lectura', totalHours: 6, activeDays }],
  });
  const enough = async (activeDays: number, from: string) => {
    const [category] = (await analytics(totals(activeDays)).execute('user', { from, to: '2026-12-28' })).activities.categories;
    return [category!.hasEnoughData, category!.activities[0]!.hasEnoughData, category!.dataMessage === null];
  };

  it('need 3 recorded dates for 7 days and 7 for 30 and 90', async () => {
    expect(await enough(3, week.from)).toEqual([true, true, true]);
    expect(await enough(2, week.from)).toEqual([false, false, false]);
    for (const from of ['2026-11-29', '2026-09-30']) {
      expect(await enough(6, from)).toEqual([false, false, false]);
      expect(await enough(7, from)).toEqual([true, true, true]);
    }
  });
});
