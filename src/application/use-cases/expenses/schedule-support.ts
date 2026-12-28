import { DomainError } from '../../../domain/errors/domain.error';
import { FixedMonthlyExpenseRepository } from '../../../domain/repositories/fixed-monthly-expense.repository';
import type { ChargeMode, ExpenseFrequency } from '../../../shared/utils/scheduled-expense';

interface ScheduleFields {
  frequency?: ExpenseFrequency;
  startDate?: string | null;
  endDate?: string | null;
  chargeMode?: ChargeMode;
}

// Returns whether schedules can be saved, and refuses a request that needs
// them when they cannot: dropping them silently would charge on its own.
export async function requireScheduleSupport(
  repository: Pick<FixedMonthlyExpenseRepository, 'supportsSchedules'>,
  dto: ScheduleFields,
): Promise<boolean> {
  const supported = await repository.supportsSchedules();
  const needed =
    (dto.frequency !== undefined && dto.frequency !== 'monthly') || !!dto.startDate || !!dto.endDate || dto.chargeMode === 'manual';
  if (needed && !supported) throw new DomainError('Los pagos recurrentes todavía no están disponibles');
  return supported;
}
