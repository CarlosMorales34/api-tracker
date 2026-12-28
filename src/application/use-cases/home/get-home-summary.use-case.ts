import { ActivityLogRepository } from '../../../domain/repositories/activity-log.repository';
import { RoutineLogRepository } from '../../../domain/repositories/routine-log.repository';
import { MoneyEntryRepository } from '../../../domain/repositories/money-entry.repository';
import { BodyMeasurementRepository } from '../../../domain/repositories/body-measurement.repository';
import { BodyGoalRepository } from '../../../domain/repositories/body-goal.repository';
import { GetWeeklyLogWeekUseCase, CategoryHoursItem } from '../weekly-log/get-weekly-log-week.use-case';
import { GetSavingsSummaryUseCase } from '../finance/get-savings-summary.use-case';
import { accumulatedSavings } from '../../../shared/utils/finance-calculations';
import { addDaysUTC, formatDateOnly, getWeekNumberForDate, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';

export interface HomeSummary {
  streak: { days: number; hasData: boolean };
  productivity: { percent: number | null; hasData: boolean };
  categoryHours: CategoryHoursItem[];
  monthlyBalance: { amount: number; income: number; expenses: number; hasData: boolean };
  currentWeight: { kg: number | null; goalKg: number; hasData: boolean };
  annualBalance: {
    year: number;
    amount: number;
    growthPercentVsPreviousYear: number | null;
    byYear: { year: number; amount: number }[];
    hasData: boolean;
  };
}

// Agrega, en un solo viaje, todo lo que pinta el Home -- reusa los mismos
// use-cases/repositorios de cada módulo (Registro semanal, Finanzas, Peso)
// en vez de duplicar sus cálculos. Cada sección trae su propio `hasData`
// para que el front pueda mostrar el estado "conociéndote" sin adivinar si
// un 0 es un dato real o simplemente ausencia de datos.
export class GetHomeSummaryUseCase {
  constructor(
    private readonly activityLogRepository: ActivityLogRepository,
    private readonly getWeeklyLogWeekUseCase: GetWeeklyLogWeekUseCase,
    private readonly moneyEntryRepository: MoneyEntryRepository,
    private readonly bodyMeasurementRepository: BodyMeasurementRepository,
    private readonly bodyGoalRepository: BodyGoalRepository,
    private readonly getSavingsSummaryUseCase: GetSavingsSummaryUseCase,
    private readonly routineLogRepository: RoutineLogRepository,
  ) {}

  // `userToday` is the local date of the user's device, used by the streak.
  async execute(userId: string, userToday: string = todayDateOnly()): Promise<HomeSummary> {
    const today = parseDateOnly(todayDateOnly());
    const { year: weekYear, weekNumber } = getWeekNumberForDate(today);
    const currentYear = today.getUTCFullYear();

    const [streak, weekDetail, monthFlow, latestMeasurement, activeGoal, yearsWithFinance] = await Promise.all([
      this.computeStreak(userId, userToday),
      this.getWeeklyLogWeekUseCase.execute(userId, weekYear, weekNumber),
      this.getSavingsSummaryUseCase.currentMonthFlow(userId),
      this.bodyMeasurementRepository.findLatest(userId),
      this.bodyGoalRepository.findActive(userId),
      this.moneyEntryRepository.findDistinctYearsWithEntries(userId),
    ]);

    const monthlyBalanceHasData = monthFlow.income > 0 || monthFlow.expense > 0;

    // targetWeightKg puede ser null (metas 'maintain'/'recomp' no siempre
    // tienen un único número) -- ahí se cae al peso inicial de la meta
    // como referencia, en vez de mostrar un 0 engañoso.
    const goalKg = activeGoal?.targetWeightKg ?? activeGoal?.startWeightKg ?? 0;

    const annualBalance = await this.computeAnnualBalance(userId, currentYear, yearsWithFinance);

    return {
      streak: { days: streak, hasData: streak > 0 },
      productivity: {
        percent: weekDetail.percent,
        hasData: weekDetail.percent !== null,
      },
      categoryHours: weekDetail.categoryHours,
      monthlyBalance: {
        amount: accumulatedSavings([monthFlow]),
        income: monthFlow.income,
        expenses: monthFlow.expense,
        hasData: monthlyBalanceHasData,
      },
      currentWeight: {
        kg: latestMeasurement?.weightKg ?? null,
        goalKg,
        hasData: latestMeasurement?.weightKg !== null && latestMeasurement?.weightKg !== undefined,
      },
      annualBalance,
    };
  }

  // A day counts with an activity log or a routine time log. While nothing is
  // logged today the streak is not broken yet: counting starts from yesterday.
  private async computeStreak(userId: string, today: string): Promise<number> {
    const [activityDates, routineDates] = await Promise.all([
      this.activityLogRepository.findLoggedDates(userId, today),
      this.routineLogRepository.findLoggedDates(userId, today),
    ]);
    const loggedDays = new Set([...activityDates, ...routineDates]);

    let cursor = parseDateOnly(today);
    if (!loggedDays.has(today)) cursor = addDaysUTC(cursor, -1);

    let streak = 0;
    while (loggedDays.has(formatDateOnly(cursor))) {
      streak += 1;
      cursor = addDaysUTC(cursor, -1);
    }
    return streak;
  }

  private async computeAnnualBalance(
    userId: string,
    currentYear: number,
    yearsWithFinance: number[],
  ): Promise<HomeSummary['annualBalance']> {
    const currentFlow = await this.getSavingsSummaryUseCase.yearFlow(userId, currentYear);
    if (currentFlow.income === 0 && currentFlow.expense === 0) {
      return { year: currentYear, amount: 0, growthPercentVsPreviousYear: null, byYear: [], hasData: false };
    }

    const otherYears = yearsWithFinance.filter((year) => year !== currentYear).slice(0, 3);
    const previousTotals = await Promise.all(
      otherYears.map(async (year) => ({
        year,
        amount: accumulatedSavings([await this.getSavingsSummaryUseCase.yearFlow(userId, year)]),
      })),
    );
    const totals = [{ year: currentYear, amount: accumulatedSavings([currentFlow]) }, ...previousTotals];

    const current = totals[0]!;
    const previous = totals[1] ?? null;
    const growthPercentVsPreviousYear =
      previous && previous.amount !== 0 ? Math.round(((current.amount - previous.amount) / Math.abs(previous.amount)) * 100) : null;

    return {
      year: currentYear,
      amount: current.amount,
      growthPercentVsPreviousYear,
      byYear: totals.slice(1),
      hasData: true,
    };
  }
}
