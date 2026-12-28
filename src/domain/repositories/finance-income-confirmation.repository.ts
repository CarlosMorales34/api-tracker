import { MoneyEntry, MoneyEntryRecurrence } from '../entities/money-entry.entity';

// One recorded income, as needed to work out what is expected next.
export interface IncomeRecord {
  name: string;
  amount: number;
  currency: string | null;
  recurrence: MoneyEntryRecurrence;
  weekStartDate: string;
  // Exact occurrence date, only for entries created by confirming it.
  confirmedDate: string | null;
  createdAt: number;
}

export interface ConfirmedOccurrence {
  seriesKey: string;
  date: string;
}

// 'occurrence' = it did not arrive; 'series' = not expected any more.
export type DismissalScope = 'occurrence' | 'series';

export interface IncomeDismissal {
  seriesKey: string;
  date: string;
  scope: DismissalScope;
  createdAt: number;
}

export interface FinanceIncomeConfirmationRepository {
  // false until migration 040 has run.
  isAvailable(): Promise<boolean>;
  findIncomeRecords(userId: string): Promise<IncomeRecord[]>;
  findConfirmedOccurrences(userId: string): Promise<ConfirmedOccurrence[]>;
  isConfirmed(userId: string, seriesKey: string, date: string): Promise<boolean>;
  // Saves the entry, marks the occurrence and raises the wallet in one
  // transaction. false (and nothing written) if it was already confirmed.
  confirm(userId: string, seriesKey: string, date: string, entry: MoneyEntry): Promise<boolean>;
  // [] until migration 043 has run.
  findDismissals(userId: string): Promise<IncomeDismissal[]>;
  dismiss(userId: string, seriesKey: string, date: string, scope: DismissalScope): Promise<void>;
}
