import { describe, expect, it } from 'vitest';
import {
  accumulatedSavings,
  annualGrowthPercent,
  budgetPercentUsed,
  budgetRemaining,
  creditAvailable,
  firstInstallmentDueDate,
  installmentCents,
  installmentDueDate,
  nextMonthlyDate,
  unpaidInstallmentsCents,
  netWorth,
  weeklyBalance,
} from './finance-calculations';

describe('finance-calculations', () => {
  describe('netWorth', () => {
    it('liquidez menos deuda -- NO suma crédito disponible', () => {
      expect(netWorth(10000, 3000)).toBe(7000);
    });
    it('puede ser negativo si la deuda supera la liquidez', () => {
      expect(netWorth(1000, 5000)).toBe(-4000);
    });
  });

  describe('creditAvailable', () => {
    it('límite menos adeudado', () => {
      expect(creditAvailable(30000, 8500)).toBe(21500);
    });
  });

  describe('budgetRemaining / budgetPercentUsed', () => {
    it('restante = presupuesto - gastado', () => {
      expect(budgetRemaining(40578, 18010)).toBe(22568);
    });
    it('% usado redondeado', () => {
      expect(budgetPercentUsed(40578, 18010)).toBe(44);
    });
    it('% usado es null si el presupuesto es 0 (no calculable, no div/0)', () => {
      expect(budgetPercentUsed(0, 500)).toBeNull();
    });
  });

  describe('weeklyBalance', () => {
    it('ingresos menos gastos', () => {
      expect(weeklyBalance({ income: 12500, expense: 3200 })).toBe(9300);
    });
    it('negativo si se gastó más de lo que ingresó', () => {
      expect(weeklyBalance({ income: 0, expense: 3200 })).toBe(-3200);
    });
  });

  describe('accumulatedSavings', () => {
    it('suma (ingreso - gasto) de cada semana', () => {
      expect(
        accumulatedSavings([
          { income: 1000, expense: 400 },
          { income: 1200, expense: 900 },
          { income: 0, expense: 200 },
        ]),
      ).toBe(700); // 600 + 300 - 200
    });
    it('array vacío = 0, no NaN ni error', () => {
      expect(accumulatedSavings([])).toBe(0);
    });
  });

  describe('annualGrowthPercent', () => {
    it('crecimiento positivo', () => {
      expect(annualGrowthPercent(120000, 100000)).toBe(20);
    });
    it('crecimiento negativo', () => {
      expect(annualGrowthPercent(80000, 100000)).toBe(-20);
    });
    it('null si no hay año anterior', () => {
      expect(annualGrowthPercent(50000, null)).toBeNull();
    });
    it('null si el año anterior fue 0 (evita división entre 0)', () => {
      expect(annualGrowthPercent(50000, 0)).toBeNull();
    });
  });
});

describe('interest-free installments', () => {
  it.each([
    [100000, 3, [33334, 33333, 33333]],
    [1001, 6, [167, 167, 167, 167, 167, 166]],
    [120000, 12, Array(12).fill(10000)],
  ])('splits %i cents in %i installments that add up exactly', (total, months, expected) => {
    const parts = Array.from({ length: months }, (_, i) => installmentCents(total, months, i + 1));

    expect(parts).toEqual(expected);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(total);
  });

  it('what is left after some paid installments matches the unpaid ones', () => {
    expect(unpaidInstallmentsCents(100000, 3, 0)).toBe(100000);
    expect(unpaidInstallmentsCents(100000, 3, 1)).toBe(66666);
    expect(unpaidInstallmentsCents(100000, 3, 3)).toBe(0);
  });

  it.each([
    ['bought before the cut-off', '2026-12-03', 5, 25, '2026-12-25'],
    ['bought on the cut-off day', '2026-12-05', 5, 25, '2026-12-25'],
    ['bought after the cut-off', '2026-12-06', 5, 25, '2027-01-25'],
    ['due day earlier in the month than the cut-off', '2026-12-20', 25, 10, '2027-01-10'],
    ['without a cut-off day: next due date after the purchase', '2026-12-25', null, 25, '2027-01-25'],
  ])('first installment when %s', (_label, purchaseDate, cutOffDay, dueDay, expected) => {
    expect(firstInstallmentDueDate(purchaseDate, cutOffDay, dueDay)).toBe(expected);
  });

  it('following installments are monthly on the due day, clamped to short months', () => {
    expect([1, 2, 3].map((n) => installmentDueDate('2026-12-31', 31, n))).toEqual(['2026-12-31', '2027-01-31', '2027-02-28']);
  });

  it('the next monthly date includes today', () => {
    expect(nextMonthlyDate(25, '2026-12-25')).toBe('2026-12-25');
    expect(nextMonthlyDate(25, '2026-12-26')).toBe('2027-01-25');
    expect(nextMonthlyDate(31, '2026-04-10')).toBe('2026-04-30');
  });
});
