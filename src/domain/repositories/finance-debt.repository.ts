import { Debt, DebtRecord } from '../entities/debt.entity';

export interface FinanceDebtRepository {
  // False until the migration that creates the tables has run.
  isAvailable(): Promise<boolean>;
  findDebts(userId: string): Promise<Debt[]>;
  findDebt(userId: string, id: string): Promise<Debt | null>;
  // Inserts or updates.
  saveDebt(debt: Debt): Promise<void>;
  // Its payments go with it.
  deleteDebt(userId: string, id: string): Promise<void>;
  findRecords(userId: string): Promise<DebtRecord[]>;
  findRecord(userId: string, id: string): Promise<DebtRecord | null>;
  saveRecord(record: DebtRecord): Promise<void>;
  deleteRecord(userId: string, id: string): Promise<void>;
}
