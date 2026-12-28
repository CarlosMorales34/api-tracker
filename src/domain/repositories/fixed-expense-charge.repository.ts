import type { ScheduledCharge } from '../../shared/utils/scheduled-expense';

export interface FixedExpenseChargeRepository {
  // Crea el cargo del mes de chargeDate solo si ese gasto no tiene ya uno en
  // ese mes calendario (aunque le hayan cambiado el día). La UNIQUE
  // (fixed_expense_id, charge_date) resuelve requests concurrentes. Devuelve
  // true solo si fue un insert nuevo (así el caller sabe si debe ajustar el
  // saldo).
  // With byMonth=false (weekly and the like) only the same date counts.
  createIfNotExists(fixedExpenseId: string, chargeDate: string, amount: number, byMonth?: boolean): Promise<boolean>;
  // Whether the expense already has a charge in the calendar month of `date`.
  hasChargeInMonth(fixedExpenseId: string, date: string): Promise<boolean>;
  // Whether that exact date has a charge.
  hasChargeOn(fixedExpenseId: string, date: string): Promise<boolean>;
  // Every settled date of the user. An amount of 0 is a skipped one.
  findByUser(userId: string): Promise<ScheduledCharge[]>;
}

export interface FixedExpenseChargeLedger extends FixedExpenseChargeRepository {
  // Like createIfNotExists, and takes the amount out of the wallet in the same
  // transaction. false (nothing written) if the month was already charged.
  chargeAndDebit(userId: string, fixedExpenseId: string, chargeDate: string, amount: number, byMonth?: boolean): Promise<boolean>;
  // Removes the charge of that date and returns its amount to the wallet.
  refund(userId: string, fixedExpenseId: string, date: string, byMonth: boolean): Promise<boolean>;
  // Sets what was really paid, moving the difference in the wallet.
  changeAmount(userId: string, fixedExpenseId: string, date: string, amount: number, byMonth: boolean): Promise<boolean>;
  // What was actually charged to the user between two dates, both included.
  sumByUserAndDateRange(userId: string, from: string, to: string): Promise<number>;
}
