import { describe, expect, it, vi } from 'vitest';
import { CreditCardRepository } from '../../../domain/repositories/credit-card.repository';
import { UpdateCreditCardUseCase } from './update-credit-card.use-case';

describe('updating a card balance and fields together', () => {
  it('does not move the balance when the other fields cannot be saved', async () => {
    const reconcileAmountOwed = vi.fn();
    const repository = {
      findById: async () => ({ userId: 'user', applyUpdate: vi.fn() }),
      update: async () => { throw new Error('cut-off day is not available'); },
      reconcileAmountOwed,
    } as unknown as CreditCardRepository;

    await expect(new UpdateCreditCardUseCase(repository).execute('user', 'card', { amountOwed: 1600, cutOffDay: 12 }))
      .rejects.toThrow('cut-off day is not available');
    expect(reconcileAmountOwed).not.toHaveBeenCalled();
  });
});
