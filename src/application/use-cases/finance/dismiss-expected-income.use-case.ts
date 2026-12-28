import { DomainError } from '../../../domain/errors/domain.error';
import {
  DismissalScope,
  FinanceIncomeConfirmationRepository,
} from '../../../domain/repositories/finance-income-confirmation.repository';
import { todayDateOnly } from '../../../shared/utils/week';
import { deriveExpectedIncome } from './expected-income';

export class DismissExpectedIncomeUseCase {
  constructor(private readonly incomeRepository: FinanceIncomeConfirmationRepository) {}

  async execute(userId: string, seriesKey: string, date: string, scope: DismissalScope): Promise<{ alreadyDismissed: boolean }> {
    if (!(await this.incomeRepository.isAvailable())) {
      throw new DomainError('Descartar ingresos aún no está disponible: falta la migración 040');
    }

    const [records, confirmed, dismissals] = await Promise.all([
      this.incomeRepository.findIncomeRecords(userId),
      this.incomeRepository.findConfirmedOccurrences(userId),
      this.incomeRepository.findDismissals(userId),
    ]);
    const { pending, next } = deriveExpectedIncome(records, confirmed, todayDateOnly(), dismissals);
    const expected = [...pending, next].some((income) => income?.seriesKey === seriesKey && income.date === date);
    if (!expected) {
      // A second tap or a replayed offline request.
      const done = dismissals.some((d) => d.seriesKey === seriesKey && d.date === date && d.scope === scope);
      if (done) return { alreadyDismissed: true };
      throw new DomainError('Ese ingreso ya no está en espera. Recarga la pantalla.');
    }

    await this.incomeRepository.dismiss(userId, seriesKey, date, scope);
    return { alreadyDismissed: false };
  }
}
