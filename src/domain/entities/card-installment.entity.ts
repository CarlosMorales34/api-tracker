// A purchase paid in N interest-free months on a card. Its unpaid installments
// are part of the card's `amountOwed`: they are never a second debt.
export interface CardInstallmentPlan {
  id: string;
  userId: string;
  cardId: string;
  name: string;
  totalAmount: number;
  months: number;
  paidCount: number;
  purchaseDate: string;
  // Month of installment 1. The day follows the card's current due day.
  firstDueDate: string;
  // True when registering it raised `amountOwed`, so deleting it takes it back.
  addedToBalance: boolean;
}
