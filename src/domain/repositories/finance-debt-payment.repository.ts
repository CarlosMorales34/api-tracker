// Payments of the single debt that existed before debt control. Nothing writes
// them any more; they still count in the past expense totals.
export interface FinanceDebtPaymentRepository {
  // Todas las semanas del usuario (debtPaid) vs. solo una semana (weekAbono).
  sumByUser(userId: string): Promise<number>;
  sumByUserAndWeek(userId: string, weekStartDate: string): Promise<number>;
  // Suma de interestAmount de la semana -- se refleja como gasto adicional
  // en el resumen semanal sin tocar daily_expenses.
  sumInterestByUserAndWeek(userId: string, weekStartDate: string): Promise<number>;
  // Mismo interés, pero por rango de fechas (YYYY-MM-DD inclusive) -- usado
  // por GetSavingsSummaryUseCase para que "ahorro = ingresos - gastos
  // reales" también cuente el interés como gasto (regla explícita: el
  // capital abonado no es gasto, el interés sí).
  sumInterestByUserAndDateRange(userId: string, from: string, to: string): Promise<number>;
}
