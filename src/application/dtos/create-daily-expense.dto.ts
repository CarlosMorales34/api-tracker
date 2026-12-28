export interface CreateDailyExpenseDto {
  name: string;
  amount: number;
  expenseDate: string;
  categoryId?: string | null;
}
