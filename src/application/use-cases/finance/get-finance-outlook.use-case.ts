import { CardInstallmentPlan } from '../../../domain/entities/card-installment.entity';
import { CreditCard } from '../../../domain/entities/credit-card.entity';
import { CardInstallmentRepository } from '../../../domain/repositories/card-installment.repository';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import { FinanceIncomeConfirmationRepository } from '../../../domain/repositories/finance-income-confirmation.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { FixedExpenseChargeRepository } from '../../../domain/repositories/fixed-expense-charge.repository';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import {
  installmentCents,
  installmentDueDate,
  nextMonthlyDate,
  round2,
  toCents,
  unpaidInstallmentsCents,
} from '../../../shared/utils/finance-calculations';
import { addDaysUTC, formatDateOnly, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';
import { occurrencesBetween, settlesByMonth, manualBoundary } from '../../../shared/utils/scheduled-expense';
import { ChargeDueFixedExpensesUseCase } from '../expenses/charge-due-fixed-expenses.use-case';
import { deriveExpectedIncome, ExpectedIncome, PendingIncome } from './expected-income';

export interface Commitment {
  type: 'fixed_expense' | 'credit_card';
  id: string;
  name: string;
  amount: number;
  // Before today when a manual payment is overdue.
  date: string;
  // Part of a card commitment that is months-without-interest installments.
  installmentsAmount?: number;
}

export interface FinanceOutlook {
  status: 'ready' | 'unavailable';
  currency: string | null;
  walletBalance: number | null;
  pendingIncome: PendingIncome[];
  nextIncome: ExpectedIncome | null;
  // Due from today until the day before the next income.
  commitments: Commitment[];
  daysUntilNextIncome: number | null;
  // null = not computable; `missing` says why. Never a made-up 0.
  available: number | null;
  perDay: number | null;
  missing: string[];
}

const UNAVAILABLE: FinanceOutlook = {
  status: 'unavailable',
  currency: null,
  walletBalance: null,
  pendingIncome: [],
  nextIncome: null,
  commitments: [],
  daysUntilNextIncome: null,
  available: null,
  perDay: null,
  missing: [],
};

// What a card takes before the next income. Its balance (`amountOwed`) already
// holds the months-without-interest purchases, so of those only the unpaid
// installments due before that income count, and the rest of the balance counts
// if the card's due day falls before it. Never more than what is owed.
export function cardCommitment(card: CreditCard, plans: CardInstallmentPlan[], today: string, nextIncome: string): Commitment | null {
  const dueDate = nextMonthlyDate(card.dueDay, today);
  let remaining = 0;
  let installments = 0;
  for (const plan of plans) {
    const total = toCents(plan.totalAmount);
    remaining += unpaidInstallmentsCents(total, plan.months, plan.paidCount);
    for (let number = plan.paidCount + 1; number <= plan.months; number += 1) {
      if (installmentDueDate(plan.firstDueDate, card.dueDay, number) >= nextIncome) break;
      installments += installmentCents(total, plan.months, number);
    }
  }
  const owed = toCents(card.amountOwed);
  const regular = dueDate < nextIncome ? Math.max(0, owed - remaining) : 0;
  const cents = Math.min(owed, regular + installments);
  if (cents <= 0) return null;
  return {
    type: 'credit_card',
    id: card.id,
    name: card.name,
    amount: cents / 100,
    // Past the due day only an installment not yet marked paid is left: due now.
    date: dueDate < nextIncome ? dueDate : today,
    ...(installments > 0 ? { installmentsAmount: Math.min(installments, cents) / 100 } : {}),
  };
}

export class GetFinanceOutlookUseCase {
  constructor(
    private readonly incomeRepository: FinanceIncomeConfirmationRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
    private readonly fixedMonthlyExpenseRepository: FixedMonthlyExpenseRepository,
    private readonly fixedExpenseChargeRepository: FixedExpenseChargeRepository,
    private readonly creditCardRepository: CreditCardRepository,
    private readonly chargeDueFixedExpenses: ChargeDueFixedExpensesUseCase,
    private readonly cardInstallmentRepository: CardInstallmentRepository,
  ) {}

  async execute(userId: string): Promise<FinanceOutlook> {
    if (!(await this.incomeRepository.isAvailable())) return UNAVAILABLE;

    // First, so what is already due is out of the wallet and not a commitment.
    await this.chargeDueFixedExpenses.execute(userId);

    const today = todayDateOnly();
    const [settings, records, confirmed, fixedExpenses, cards, plans, dismissals] = await Promise.all([
      this.financeSettingsRepository.find(userId),
      this.incomeRepository.findIncomeRecords(userId),
      this.incomeRepository.findConfirmedOccurrences(userId),
      this.fixedMonthlyExpenseRepository.findAllByUserId(userId),
      this.creditCardRepository.findAllByUserId(userId),
      this.cardInstallmentRepository.findAllByUserId(userId),
      this.incomeRepository.findDismissals(userId),
    ]);
    const { pending, next, currencies } = deriveExpectedIncome(records, confirmed, today, dismissals);

    const missing: string[] = [];
    if (!settings) missing.push('Tu saldo de cartera: captúralo en Patrimonio.');
    if (!next) missing.push('La fecha de tu próximo ingreso: registra en Ingresos uno recurrente, de semanal a mensual.');
    if (settings && currencies.some((currency) => currency !== settings.currency)) {
      missing.push(`Una sola moneda: tienes ingresos recurrentes en una moneda distinta a ${settings.currency}.`);
    }
    for (const expense of fixedExpenses) {
      if (expense.frequency === 'monthly' && expense.dayOfMonth === null) {
        missing.push(`El día de cobro del gasto programado "${expense.name}".`);
      }
    }

    const commitments: Commitment[] = [];
    if (next) {
      for (const expense of fixedExpenses) {
        const schedule = expense.schedule();
        // Manual ones count from their boundary, so the overdue ones too.
        const from = schedule.chargeMode === 'manual' ? (manualBoundary(schedule) ?? today) : today;
        for (const date of occurrencesBetween(schedule, from, formatDateOnly(addDaysUTC(parseDateOnly(next.date), -1)))) {
          const settled = settlesByMonth(schedule.frequency)
            ? await this.fixedExpenseChargeRepository.hasChargeInMonth(expense.id, date)
            : await this.fixedExpenseChargeRepository.hasChargeOn(expense.id, date);
          if (!settled) {
            commitments.push({ type: 'fixed_expense', id: expense.id, name: expense.name, amount: expense.amount, date });
          }
        }
      }
      for (const card of cards) {
        const commitment = cardCommitment(card, plans.filter((plan) => plan.cardId === card.id), today, next.date);
        if (commitment) commitments.push(commitment);
      }
      commitments.sort((a, b) => a.date.localeCompare(b.date));
    }

    const days = next
      ? Math.round((parseDateOnly(next.date).getTime() - parseDateOnly(today).getTime()) / 86400000)
      : null;
    const available =
      settings && days !== null && missing.length === 0
        ? commitments.reduce((cents, commitment) => cents - toCents(commitment.amount), toCents(settings.walletBalance)) / 100
        : null;

    return {
      status: 'ready',
      currency: settings?.currency ?? null,
      walletBalance: settings?.walletBalance ?? null,
      pendingIncome: pending,
      nextIncome: next,
      commitments,
      daysUntilNextIncome: days,
      available,
      perDay: available !== null && days !== null ? round2(available / days) : null,
      missing,
    };
  }
}
