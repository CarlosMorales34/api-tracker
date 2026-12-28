export type MoneyEntryType = 'income' | 'expense';
// biweekly = every 14 days; semimonthly = day 15 and last day of each month.
export type MoneyEntryRecurrence = 'unique' | 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'yearly';

export interface MoneyEntryProps {
  id: string;
  userId: string;
  type: MoneyEntryType;
  name: string;
  amount: number;
  recurrence: MoneyEntryRecurrence;
  weekStartDate: string;
  // Moneda vigente al momento de crear la entrada -- inmutable después,
  // nunca se reinterpreta si el usuario cambia su moneda en Ajustes. NULL
  // solo en filas de antes de esta columna que no pudieron backfillearse.
  currency: string | null;
}

export class MoneyEntry {
  private constructor(private props: MoneyEntryProps) {}

  static create(props: {
    id: string;
    userId: string;
    type: MoneyEntryType;
    name: string;
    amount: number;
    recurrence: MoneyEntryRecurrence;
    weekStartDate: string;
    currency: string;
  }): MoneyEntry {
    if (!props.name.trim()) {
      throw new Error('MoneyEntry name cannot be empty');
    }
    if (!Number.isFinite(props.amount) || props.amount <= 0) {
      throw new Error('MoneyEntry amount must be a positive number');
    }

    return new MoneyEntry({ ...props });
  }

  static fromPersistence(props: MoneyEntryProps): MoneyEntry {
    return new MoneyEntry(props);
  }

  get id(): string {
    return this.props.id;
  }

  get userId(): string {
    return this.props.userId;
  }

  get type(): MoneyEntryType {
    return this.props.type;
  }

  get name(): string {
    return this.props.name;
  }

  get amount(): number {
    return this.props.amount;
  }

  get weekStartDate(): string {
    return this.props.weekStartDate;
  }

  get recurrence(): MoneyEntryRecurrence {
    return this.props.recurrence;
  }

  get currency(): string | null {
    return this.props.currency;
  }

  applyUpdate(changes: { name?: string; amount?: number; recurrence?: MoneyEntryRecurrence }): void {
    if (changes.name !== undefined) {
      if (!changes.name.trim()) {
        throw new Error('MoneyEntry name cannot be empty');
      }
      this.props.name = changes.name;
    }
    if (changes.amount !== undefined) {
      if (!Number.isFinite(changes.amount) || changes.amount <= 0) {
        throw new Error('MoneyEntry amount must be a positive number');
      }
      this.props.amount = changes.amount;
    }
    if (changes.recurrence !== undefined) {
      this.props.recurrence = changes.recurrence;
    }
  }

  toJSON(): {
    id: string;
    type: MoneyEntryType;
    name: string;
    amount: number;
    recurrence: MoneyEntryRecurrence;
    weekStartDate: string;
    currency: string | null;
  } {
    return {
      id: this.props.id,
      type: this.props.type,
      name: this.props.name,
      amount: this.props.amount,
      recurrence: this.props.recurrence,
      weekStartDate: this.props.weekStartDate,
      currency: this.props.currency,
    };
  }
}
