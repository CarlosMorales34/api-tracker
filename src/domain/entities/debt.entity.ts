// Debt control: what is owed and what has been paid towards it. Nothing here
// moves the wallet, the expenses or the net worth.
export interface Debt {
  id: string;
  userId: string;
  name: string;
  // What was owed when it was captured; the balance is this minus the payments.
  amount: number;
  // Only used to simulate the payoff.
  annualRate: number | null;
  monthlyPayment: number | null;
}

export interface DebtRecord {
  id: string;
  userId: string;
  debtId: string;
  date: string;
  amount: number;
  // The part of the payment that does not lower the debt.
  interestAmount: number;
}
