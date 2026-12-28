import { CardInstallmentPlan } from '../entities/card-installment.entity';

// Every method is scoped to the user. Writes move the plan and the card (and
// the wallet) in one transaction.
export interface CardInstallmentRepository {
  // false until migration 043 has run.
  isAvailable(): Promise<boolean>;
  // [] until migration 043 has run.
  findAllByUserId(userId: string): Promise<CardInstallmentPlan[]>;
  // Adds what is left to pay to the card balance when `addedToBalance`;
  // otherwise the balance must already hold it.
  create(plan: CardInstallmentPlan): Promise<void>;
  // Pays installment `number`, once. With `adjustBalances` it leaves the wallet
  // and the card balance; without it only the plan advances.
  pay(userId: string, planId: string, number: number, adjustBalances: boolean): Promise<{ alreadyPaid: boolean }>;
  delete(userId: string, planId: string): Promise<void>;
}
