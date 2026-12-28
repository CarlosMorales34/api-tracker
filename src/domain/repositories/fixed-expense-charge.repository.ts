export interface FixedExpenseChargeRepository {
  // Crea el cargo del mes de chargeDate solo si ese gasto no tiene ya uno en
  // ese mes calendario (aunque le hayan cambiado el día). La UNIQUE
  // (fixed_expense_id, charge_date) resuelve requests concurrentes. Devuelve
  // true solo si fue un insert nuevo (así el caller sabe si debe ajustar el
  // saldo).
  createIfNotExists(fixedExpenseId: string, chargeDate: string, amount: number): Promise<boolean>;
  // Whether the expense already has a charge in the calendar month of `date`.
  hasChargeInMonth(fixedExpenseId: string, date: string): Promise<boolean>;
}

export interface FixedExpenseChargeLedger extends FixedExpenseChargeRepository {
  // Like createIfNotExists, and takes the amount out of the wallet in the same
  // transaction. false (nothing written) if the month was already charged.
  chargeAndDebit(userId: string, fixedExpenseId: string, chargeDate: string, amount: number): Promise<boolean>;
  // What was actually charged to the user between two dates, both included.
  sumByUserAndDateRange(userId: string, from: string, to: string): Promise<number>;
}
