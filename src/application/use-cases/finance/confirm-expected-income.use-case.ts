import { randomUUID } from 'node:crypto';
import { DEFAULT_FINANCE_SETTINGS } from '../../../domain/entities/finance-settings.entity';
import { MoneyEntry } from '../../../domain/entities/money-entry.entity';
import { DomainError } from '../../../domain/errors/domain.error';
import { FinanceIncomeConfirmationRepository } from '../../../domain/repositories/finance-income-confirmation.repository';
import { FinanceSettingsRepository } from '../../../domain/repositories/finance-settings.repository';
import { formatDateOnly, getWeekStart, parseDateOnly, todayDateOnly } from '../../../shared/utils/week';
import { deriveExpectedIncome } from './expected-income';

export class ConfirmExpectedIncomeUseCase {
  constructor(
    private readonly incomeRepository: FinanceIncomeConfirmationRepository,
    private readonly financeSettingsRepository: FinanceSettingsRepository,
  ) {}

  async execute(userId: string, seriesKey: string, date: string): Promise<{ alreadyConfirmed: boolean }> {
    if (!(await this.incomeRepository.isAvailable())) {
      throw new DomainError('Confirmar ingresos aún no está disponible: falta la migración 040');
    }

    const [records, confirmed, settings, dismissals] = await Promise.all([
      this.incomeRepository.findIncomeRecords(userId),
      this.incomeRepository.findConfirmedOccurrences(userId),
      this.financeSettingsRepository.find(userId),
      this.incomeRepository.findDismissals(userId),
    ]);
    const income = deriveExpectedIncome(records, confirmed, todayDateOnly(), dismissals).pending.find(
      (pending) => pending.seriesKey === seriesKey && pending.date === date,
    );
    if (!income) {
      // A second tap or a retry: it is no longer pending because it is done.
      if (await this.incomeRepository.isConfirmed(userId, seriesKey, date)) return { alreadyConfirmed: true };
      throw new DomainError('Ese ingreso ya no está pendiente. Recarga la pantalla.');
    }

    const walletCurrency = (settings ?? DEFAULT_FINANCE_SETTINGS).currency;
    const currency = income.currency ?? walletCurrency;
    if (currency !== walletCurrency) {
      throw new DomainError(`El ingreso está en ${currency} y la cartera en ${walletCurrency}: no se puede sumar en otra moneda`);
    }

    const entry = MoneyEntry.create({
      id: randomUUID(),
      userId,
      type: 'income',
      name: income.name,
      amount: income.amount,
      recurrence: income.recurrence,
      weekStartDate: formatDateOnly(getWeekStart(parseDateOnly(date))),
      currency,
    });
    const saved = await this.incomeRepository.confirm(userId, seriesKey, date, entry);
    return { alreadyConfirmed: !saved };
  }
}
