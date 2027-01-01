import { CardInstallmentPlan } from '../../../domain/entities/card-installment.entity';
import { CreditCard } from '../../../domain/entities/credit-card.entity';
import { FixedMonthlyExpense } from '../../../domain/entities/fixed-monthly-expense.entity';
import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import { FinanceIncomeConfirmationRepository } from '../../../domain/repositories/finance-income-confirmation.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import {
  installmentCents,
  installmentDueDate,
  monthlyOccurrenceDate,
  nextMonthlyDate,
  toCents,
  unpaidInstallmentsCents,
} from '../../../shared/utils/finance-calculations';
import { chargeFor, manualBoundary, occurrencesBetween, ScheduledCharge } from '../../../shared/utils/scheduled-expense';
import { addDaysUTC, formatDateOnly, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';
import { deriveExpectedIncome, ExpectedIncome } from './expected-income';

const PAYCHECKS = 6;

export interface PlannedPayment {
  type: 'scheduled' | 'credit_card';
  id: string;
  name: string;
  date: string;
  amount: number;
  status: 'pending' | 'overdue' | 'paid' | 'skipped';
  // null for card payments, which are settled in Patrimonio.
  mode: 'auto' | 'manual' | null;
}

export interface PaymentPeriod {
  kind: 'current' | 'paycheck' | 'month';
  from: string;
  to: string;
  // null = no income known for this period; never a made-up 0.
  income: number | null;
  incomeNames: string[];
  items: PlannedPayment[];
  total: number;
  pending: number;
  // Income minus what is still to be paid. Daily spending is not in it.
  left: number | null;
}

export interface PaymentPlan {
  // Whether payments can be marked and new frequencies saved.
  canEdit: boolean;
  currency: string | null;
  walletBalance: number | null;
  missing: string[];
  periods: PaymentPeriod[];
}

interface Span {
  kind: PaymentPeriod['kind'];
  from: string;
  to: string;
  income: ExpectedIncome[];
}

const shift = (date: string, days: number) => formatDateOnly(addDaysUTC(parseDateOnly(date), days));

// Current period plus one per expected pay day; calendar months without them.
// The current one starts on the last pay day, or with the month.
function spans(today: string, upcoming: ExpectedIncome[], lastPayDay: string | null): Span[] {
  const days = [...new Set(upcoming.map((income) => income.date))];
  if (days.length > PAYCHECKS) {
    return [
      { kind: 'current', from: lastPayDay ?? `${today.slice(0, 7)}-01`, to: shift(days[0]!, -1), income: [] },
      ...days.slice(0, PAYCHECKS).map((day, index) => ({
        kind: 'paycheck' as const,
        from: day,
        to: shift(days[index + 1]!, -1),
        income: upcoming.filter((income) => income.date === day),
      })),
    ];
  }
  const [year, month] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: PAYCHECKS }, (_, index) => {
    const first = new Date(Date.UTC(year, month - 1 + index, 1));
    const from = monthlyOccurrenceDate(first.getUTCFullYear(), first.getUTCMonth() + 1, 1);
    return {
      kind: index === 0 ? ('current' as const) : ('month' as const),
      from,
      to: monthlyOccurrenceDate(first.getUTCFullYear(), first.getUTCMonth() + 1, 31),
      income: [],
    };
  });
}

// The current period shows what belongs to it, paid or not, plus every manual
// payment still overdue.
function scheduledPayments(
  expense: FixedMonthlyExpense,
  charges: ScheduledCharge[],
  span: Span,
  today: string,
): PlannedPayment[] {
  const schedule = expense.schedule();
  const since = schedule.chargeMode === 'manual' ? manualBoundary(schedule) : null;
  const from = span.kind === 'current' && since && since < span.from ? since : span.from;

  return occurrencesBetween(schedule, from, span.to).flatMap((date) => {
    const charge = chargeFor(schedule, date, charges);
    const past = date < today;
    if (charge) {
      // What is before the period is history, unless marked during it: that
      // one must stay to be corrected or unmarked.
      if (date < span.from && !(charge.settledOn && charge.settledOn >= span.from)) return [];
    } else if (past && (schedule.chargeMode === 'auto' || (since !== null && date < since))) {
      // Automatic ones that passed are never charged.
      return [];
    }
    const status = charge ? (charge.amount === 0 ? 'skipped' : 'paid') : past ? 'overdue' : 'pending';
    return [
      {
        type: 'scheduled' as const,
        id: expense.id,
        name: expense.name,
        date,
        amount: charge && charge.amount > 0 ? charge.amount : schedule.amount,
        status,
        mode: schedule.chargeMode,
      },
    ];
  });
}

// Installments fall in the period of their due date. The rest of a card
// balance only shows in the current period: what will be owed later is unknown.
function cardPayments(card: CreditCard, plans: CardInstallmentPlan[], span: Span, today: string): PlannedPayment[] {
  const current = span.kind === 'current';
  const inSpan = (date: string) => date <= span.to && (current || date >= span.from);
  let remaining = 0;
  const due: { date: string; cents: number }[] = [];
  for (const plan of plans) {
    const total = toCents(plan.totalAmount);
    remaining += unpaidInstallmentsCents(total, plan.months, plan.paidCount);
    for (let number = plan.paidCount + 1; number <= plan.months; number += 1) {
      const date = installmentDueDate(plan.firstDueDate, card.dueDay, number);
      if (inSpan(date)) due.push({ date, cents: installmentCents(total, plan.months, number) });
    }
  }
  const regular = Math.max(0, toCents(card.amountOwed) - remaining);
  if (regular > 0 && current) due.push({ date: nextMonthlyDate(card.dueDay, today), cents: regular });

  const cents = due.reduce((sum, item) => sum + item.cents, 0);
  if (cents === 0) return [];
  const date = due.map((item) => item.date).sort()[0]!;
  return [
    {
      type: 'credit_card',
      id: card.id,
      name: card.name,
      date: date < today ? today : date,
      amount: cents / 100,
      status: 'pending',
      mode: null,
    },
  ];
}

export class GetPaymentPlanUseCase {
  constructor(
    private readonly incomeRepository: FinanceIncomeConfirmationRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly fixedExpenseChargeRepository: Pick<FixedExpenseChargeRepository, 'findByUser'>,
    private readonly creditCardRepository: CreditCardRepository,
    private readonly chargeDueFixedExpenses: ChargeDueFixedExpensesUseCase,
    private readonly cardInstallmentRepository: CardInstallmentRepository,
  ) {}

  async execute(userId: string, today: string = todayDateOnly()): Promise<PaymentPlan> {
    // First, so what is already due shows as paid.
    await this.chargeDueFixedExpenses.execute(userId);

    const hasIncome = await this.incomeRepository.isAvailable();
    const [canEdit, settings, records, confirmed, dismissals, expenses, charges, cards, plans] = await Promise.all([
      this.fixedMonthlyExpenseRepository.supportsSchedules(),
      this.financeSettingsRepository.find(userId),
      hasIncome ? this.incomeRepository.findIncomeRecords(userId) : [],
      hasIncome ? this.incomeRepository.findConfirmedOccurrences(userId) : [],
      hasIncome ? this.incomeRepository.findDismissals(userId) : [],
      this.fixedMonthlyExpenseRepository.findAllByUserId(userId),
      this.fixedExpenseChargeRepository.findByUser(userId),
      this.creditCardRepository.findAllByUserId(userId),
      this.cardInstallmentRepository.findAllByUserId(userId),
    ]);
    const { upcoming, currencies, lastPayDay } = deriveExpectedIncome(records, confirmed, today, dismissals);
    const oneCurrency = !settings || currencies.every((currency) => currency === settings.currency);
    const periods = spans(today, upcoming, lastPayDay);

    const missing: string[] = [];
    if (periods.every((period) => period.kind !== 'paycheck')) {
      missing.push('Tus días de cobro: registra en Ingresos uno recurrente, de semanal a mensual.');
    }
    if (!oneCurrency) missing.push(`Una sola moneda: tienes ingresos recurrentes en una moneda distinta a ${settings!.currency}.`);
    for (const expense of expenses) {
      if (expense.frequency === 'monthly' && expense.dayOfMonth === null) {
        missing.push(`El día de cobro del gasto programado "${expense.name}".`);
      }
    }

    return {
      canEdit,
      currency: settings?.currency ?? null,
      walletBalance: settings?.walletBalance ?? null,
      missing,
      periods: periods.map((span) => {
        const items = [
          ...expenses.flatMap((expense) => scheduledPayments(expense, charges, span, today)),
          ...cards.flatMap((card) => cardPayments(card, plans.filter((plan) => plan.cardId === card.id), span, today)),
        ].sort((a, b) => a.date.localeCompare(b.date));
        const sum = (list: PlannedPayment[]) => list.reduce((cents, item) => cents + toCents(item.amount), 0);
        const total = sum(items.filter((item) => item.status !== 'skipped'));
        const pending = sum(items.filter((item) => item.status === 'pending' || item.status === 'overdue'));
        const income =
          span.income.length > 0 && oneCurrency ? span.income.reduce((cents, item) => cents + toCents(item.amount), 0) : null;
        return {
          kind: span.kind,
          from: span.from,
          to: span.to,
          income: income === null ? null : income / 100,
          incomeNames: span.income.map((item) => item.name),
          items,
          total: total / 100,
          pending: pending / 100,
          left: income === null ? null : (income - pending) / 100,
        };
      }),
    };
  }
}
