import type { ChargeMode, ExpenseFrequency, Schedule } from '../../shared/utils/scheduled-expense';
import { monthlyOccurrenceDate } from '../../shared/utils/finance-calculations';
import { DomainError } from '../errors/domain.error';

export interface FixedMonthlyExpenseProps {
  id: string;
  userId: string;
  name: string;
  amount: number;
  dayOfMonth: number | null;
  description: string | null;
  // Absent on expenses saved before the planner: monthly and automatic.
  frequency?: ExpenseFrequency;
  startDate?: string | null;
  endDate?: string | null;
  chargeMode?: ChargeMode;
  manualSince?: string | null;
}

export interface FixedMonthlyExpenseChanges {
  name?: string;
  amount?: number;
  dayOfMonth?: number | null;
  description?: string | null;
  frequency?: ExpenseFrequency;
  startDate?: string | null;
  endDate?: string | null;
  chargeMode?: ChargeMode;
}

// Keeps day and dates consistent with the frequency.
function normalize<T extends FixedMonthlyExpenseProps>(props: T): T {
  const frequency = props.frequency ?? 'monthly';
  const monthly = frequency === 'monthly';
  if (!monthly && !props.startDate) throw new DomainError('Indica la primera fecha de este gasto');
  if (props.startDate && props.endDate && props.endDate < props.startDate) {
    throw new DomainError('La fecha final no puede ser anterior a la primera');
  }
  return { ...props, frequency, dayOfMonth: monthly ? props.dayOfMonth : null };
}

const dayOf = (date: string) => Number(date.slice(8, 10));

export class FixedMonthlyExpense {
  private constructor(private props: FixedMonthlyExpenseProps) {}

  static create(props: FixedMonthlyExpenseProps): FixedMonthlyExpense {
    if (!props.name.trim()) {
      throw new Error('FixedMonthlyExpense name cannot be empty');
    }
    if (!Number.isFinite(props.amount) || props.amount <= 0) {
      throw new Error('FixedMonthlyExpense amount must be a positive number');
    }
    if (props.dayOfMonth !== null && (!Number.isInteger(props.dayOfMonth) || props.dayOfMonth < 1 || props.dayOfMonth > 31)) {
      throw new Error('FixedMonthlyExpense dayOfMonth must be between 1 and 31');
    }

    // The first date says which day of the month.
    return new FixedMonthlyExpense(normalize({ ...props, dayOfMonth: props.startDate ? dayOf(props.startDate) : props.dayOfMonth }));
  }

  static fromPersistence(props: FixedMonthlyExpenseProps): FixedMonthlyExpense {
    return new FixedMonthlyExpense(props);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get name(): string {
    return this.props.name;
  }

  get amount(): number {
    return this.props.amount;
  }

  get dayOfMonth(): number | null {
    return this.props.dayOfMonth;
  }

  get description(): string | null {
    return this.props.description;
  }

  get frequency(): ExpenseFrequency {
    return this.props.frequency ?? 'monthly';
  }

  get startDate(): string | null {
    return this.props.startDate ?? null;
  }

  get endDate(): string | null {
    return this.props.endDate ?? null;
  }

  get chargeMode(): ChargeMode {
    return this.props.chargeMode ?? 'auto';
  }

  get manualSince(): string | null {
    return this.props.manualSince ?? null;
  }

  schedule(): Schedule {
    return {
      id: this.id,
      amount: Number(this.amount),
      dayOfMonth: this.dayOfMonth,
      frequency: this.frequency,
      startDate: this.startDate,
      endDate: this.endDate,
      chargeMode: this.chargeMode,
      manualSince: this.manualSince,
    };
  }

  // `today` is where the dates of an expense that turns manual start counting.
  applyUpdate(changes: FixedMonthlyExpenseChanges, today?: string): void {
    if (changes.name !== undefined && !changes.name.trim()) {
      throw new Error('FixedMonthlyExpense name cannot be empty');
    }
    if (changes.amount !== undefined && (!Number.isFinite(changes.amount) || changes.amount <= 0)) {
      throw new Error('FixedMonthlyExpense amount must be a positive number');
    }
    const day = changes.dayOfMonth;
    if (day !== undefined && day !== null && (!Number.isInteger(day) || day < 1 || day > 31)) {
      throw new Error('FixedMonthlyExpense dayOfMonth must be between 1 and 31');
    }

    const next: FixedMonthlyExpenseProps = { ...this.props };
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) Object.assign(next, { [key]: value });
    }
    if (changes.startDate) next.dayOfMonth = dayOf(changes.startDate);
    // Without this, every month since it exists would show as overdue.
    if (changes.chargeMode !== undefined && changes.chargeMode !== this.chargeMode) {
      next.manualSince = changes.chargeMode === 'manual' ? (today ?? null) : null;
    }
    // A first date that was the due day stays the first date on its new day.
    // Only for an edit: creation sets the first date before the day.
    if (today && day !== undefined && day !== null && !changes.startDate && next.startDate && this.dayOfMonth !== null) {
      const [year, month] = next.startDate.split('-').map(Number) as [number, number];
      if (next.startDate === monthlyOccurrenceDate(year, month, this.dayOfMonth)) {
        next.startDate = monthlyOccurrenceDate(year, month, day);
      }
    }
    this.props = normalize(next);
  }

  toJSON() {
    return {
      id: this.props.id,
      name: this.props.name,
      amount: this.props.amount,
      dayOfMonth: this.props.dayOfMonth,
      description: this.props.description,
      frequency: this.frequency,
      startDate: this.startDate,
      endDate: this.endDate,
      chargeMode: this.chargeMode,
      manualSince: this.manualSince,
    };
  }
}
