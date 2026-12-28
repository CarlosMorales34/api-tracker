import { Router, RequestHandler } from 'express';
import { FinanceController } from '../controllers/finance.controller';
import { IdempotencyRepository } from '../../domain/repositories/idempotency.repository';
import { idempotency } from '../middlewares/idempotency.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import {
  confirmExpectedIncomeSchema,
  createDebtPaymentSchema,
  createMoneyEntrySchema,
  createSavingsEntrySchema,
  dismissExpectedIncomeSchema,
  putFinanceAnnualIncomeSchema,
  reconcileWalletSchema,
  updateFinanceSettingsSchema,
  updateMoneyEntrySchema,
  updateMonthlyBudgetSchema,
} from '../validators/finance.validators';

const CREATE_ENTRY_ROUTE = 'finance-entries:create';
const CREATE_DEBT_PAYMENT_ROUTE = 'finance-debt-payments:create';
const CREATE_SAVINGS_ROUTE = 'finance-savings:create';

/**
 * @openapi
 * components:
 *   schemas:
 *     MoneyEntry:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         type: { type: string, enum: [income, expense] }
 *         name: { type: string }
 *         amount: { type: number }
 *         recurrence: { type: string, enum: [unique, weekly, biweekly, semimonthly, monthly, yearly] }
 *         weekStartDate: { type: string, format: date }
 *     FinanceAnnualIncome:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         year: { type: integer }
 *         amount: { type: number }
 *         growthPercent:
 *           type: number
 *           nullable: true
 *           description: "% vs. el año inmediato anterior con dato capturado; null si no existe ese año o su monto es 0."
 *     FinanceSettings:
 *       type: object
 *       properties:
 *         debtTotal: { type: number }
 *         currency: { type: string, enum: [MXN, USD] }
 *         week1AnchorDate:
 *           type: string
 *           format: date
 *           nullable: true
 *           description: Ancla para la numeración de semana en Finanzas (no afecta el agrupamiento sábado-a-viernes real).
 *         walletBalance:
 *           type: number
 *           description: Saldo de cartera (liquidez) -- corregible a mano, ajustado automáticamente al registrar ingresos/gastos variables.
 *     FinanceWeekSummary:
 *       type: object
 *       properties:
 *         weekStartDate: { type: string, format: date }
 *         income: { type: array, items: { $ref: '#/components/schemas/MoneyEntry' } }
 *         totalIncome: { type: number }
 *         totalExpense:
 *           type: number
 *           description: Suma de Gastos diarios (fijos + variables) de la semana -- Finanzas ya no captura gastos, evita duplicar el dato.
 *         debtTotal: { type: number }
 *         debtPaid: { type: number }
 *         debtRemaining: { type: number }
 *         weekAbono: { type: number }
 *         savingsAccumulated: { type: number }
 *         weekSavings: { type: number }
 *         currency: { type: string, enum: [MXN, USD] }
 *         week1AnchorDate: { type: string, format: date, nullable: true }
 *         walletBalance: { type: number }
 */
export function financeRoutes(
  controller: FinanceController,
  authenticateMiddleware: RequestHandler,
  idempotencyRepository: IdempotencyRepository,
): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  /**
   * @openapi
   * /api/finance/settings:
   *   get:
   *     tags: [Finance]
   *     summary: Settings financieros del usuario autenticado (deuda total y moneda)
   *     description: Si el usuario no tiene fila en user_finance_settings, devuelve el default { debtTotal 0, currency MXN } sin crear fila.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Settings del usuario
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/FinanceSettings' }
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/settings', controller.getSettings);

  /**
   * @openapi
   * /api/finance/settings:
   *   put:
   *     tags: [Finance]
   *     summary: Actualizar (upsert) los settings financieros del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               debtTotal: { type: number, minimum: 0 }
   *               currency: { type: string, enum: [MXN, USD] }
   *               week1AnchorDate: { type: string, format: date, nullable: true }
   *     responses:
   *       200:
   *         description: Settings actualizados (estado completo)
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/FinanceSettings' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.put('/settings', validateBody(updateFinanceSettingsSchema), controller.updateSettings);

  /**
   * @openapi
   * /api/finance/weeks/{weekStartDate}:
   *   get:
   *     tags: [Finance]
   *     summary: Resumen financiero de una semana (sábado a viernes) del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: weekStartDate
   *         required: true
   *         schema: { type: string, format: date }
   *         description: Sábado de inicio de semana, YYYY-MM-DD
   *     responses:
   *       200:
   *         description: Resumen de la semana
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/FinanceWeekSummary' }
   *       400:
   *         description: weekStartDate inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/weeks/:weekStartDate', controller.getWeekSummary);

  /**
   * @openapi
   * /api/finance/entries:
   *   post:
   *     tags: [Finance]
   *     summary: Crear un ingreso o gasto de una semana propia del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: header
   *         name: Idempotency-Key
   *         required: false
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [type, name, amount, weekStartDate]
   *             properties:
   *               type: { type: string, enum: [income, expense] }
   *               name: { type: string, maxLength: 150 }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *               recurrence:
   *                 type: string
   *                 enum: [unique, weekly, biweekly, semimonthly, monthly, yearly]
   *                 default: unique
   *               weekStartDate: { type: string, format: date }
   *     responses:
   *       201:
   *         description: Entrada creada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/MoneyEntry' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/entries', idempotency(idempotencyRepository, CREATE_ENTRY_ROUTE), validateBody(createMoneyEntrySchema), controller.createEntry);

  /**
   * @openapi
   * /api/finance/entries/{id}:
   *   patch:
   *     tags: [Finance]
   *     summary: Actualizar name/amount de una entrada propia del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *               recurrence: { type: string, enum: [unique, weekly, biweekly, semimonthly, monthly, yearly] }
   *     responses:
   *       200:
   *         description: Entrada actualizada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/MoneyEntry' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.patch('/entries/:id', validateBody(updateMoneyEntrySchema), controller.updateEntry);

  /**
   * @openapi
   * /api/finance/entries/{id}:
   *   delete:
   *     tags: [Finance]
   *     summary: Eliminar una entrada propia del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Entrada eliminada
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/entries/:id', controller.deleteEntry);

  /**
   * @openapi
   * /api/finance/debt-payments:
   *   post:
   *     tags: [Finance]
   *     summary: Registrar un abono a deuda en una semana del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: header
   *         name: Idempotency-Key
   *         required: false
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [weekStartDate, amount]
   *             properties:
   *               weekStartDate: { type: string, format: date }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *     responses:
   *       201:
   *         description: Abono registrado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 id: { type: string, format: uuid }
   *                 weekStartDate: { type: string, format: date }
   *                 amount: { type: number }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post(
    '/debt-payments',
    idempotency(idempotencyRepository, CREATE_DEBT_PAYMENT_ROUTE),
    validateBody(createDebtPaymentSchema),
    controller.createDebtPayment,
  );

  /**
   * @openapi
   * /api/finance/savings:
   *   post:
   *     tags: [Finance]
   *     summary: Registrar ahorro en una semana del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: header
   *         name: Idempotency-Key
   *         required: false
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [weekStartDate, amount]
   *             properties:
   *               weekStartDate: { type: string, format: date }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *     responses:
   *       201:
   *         description: Ahorro registrado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 id: { type: string, format: uuid }
   *                 weekStartDate: { type: string, format: date }
   *                 amount: { type: number }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post(
    '/savings',
    idempotency(idempotencyRepository, CREATE_SAVINGS_ROUTE),
    validateBody(createSavingsEntrySchema),
    controller.createSavings,
  );

  /**
   * @openapi
   * /api/finance/annual-income:
   *   get:
   *     tags: [Finance]
   *     summary: Historial de ingresos totales por año del usuario autenticado
   *     description: Capturado a mano por el usuario (independiente de finance_entries) para comparar incremento/decremento año contra año. Ordenado desc por año.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Historial de ingresos anuales
   *         content:
   *           application/json:
   *             schema:
   *               type: array
   *               items: { $ref: '#/components/schemas/FinanceAnnualIncome' }
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/annual-income', controller.listAnnualIncome);

  /**
   * @openapi
   * /api/finance/annual-income:
   *   put:
   *     tags: [Finance]
   *     summary: Capturar (o actualizar) el ingreso total de un año del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [year, amount]
   *             properties:
   *               year: { type: integer }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *     responses:
   *       200:
   *         description: Ingreso anual guardado
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 id: { type: string, format: uuid }
   *                 year: { type: integer }
   *                 amount: { type: number }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.put('/annual-income', validateBody(putFinanceAnnualIncomeSchema), controller.putAnnualIncome);

  /**
   * @openapi
   * /api/finance/annual-income/{id}:
   *   delete:
   *     tags: [Finance]
   *     summary: Eliminar un ingreso anual propio del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Ingreso anual eliminado
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/annual-income/:id', controller.deleteAnnualIncome);

  /**
   * @openapi
   * /api/finance/wallet:
   *   put:
   *     tags: [Finance]
   *     summary: Conciliar el saldo de cartera (liquidez) del usuario autenticado
   *     description: Registra la diferencia entre el saldo contado y el calculado como un FinanceAdjustment auditable, y aplica el nuevo saldo -- ya no sobrescribe en silencio (antes PUT /wallet {balance}).
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [countedBalance]
   *             properties:
   *               countedBalance: { type: number }
   *               reason: { type: string, nullable: true, maxLength: 280 }
   *     responses:
   *       200:
   *         description: Settings actualizados + el ajuste registrado
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.put('/wallet', validateBody(reconcileWalletSchema), controller.reconcileWallet);

  /**
   * @openapi
   * /api/finance/monthly-budget:
   *   get:
   *     tags: [Finance]
   *     summary: Presupuesto mensual y su avance para un año+mes del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: year
   *         required: true
   *         schema: { type: integer }
   *       - in: query
   *         name: month
   *         required: true
   *         schema: { type: integer, minimum: 1, maximum: 12 }
   *     responses:
   *       200:
   *         description: Resumen de presupuesto (budgetAmount null si no hay presupuesto asignado ese mes)
   *       400:
   *         description: year/month inválidos
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/monthly-budget', controller.getMonthlyBudget);

  /**
   * @openapi
   * /api/finance/monthly-budget:
   *   put:
   *     tags: [Finance]
   *     summary: Asignar el presupuesto de un año+mes del usuario autenticado
   *     description: Nunca reescribe un mes pasado -- cada año+mes es su propia fila.
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [year, month, amount]
   *             properties:
   *               year: { type: integer }
   *               month: { type: integer, minimum: 1, maximum: 12 }
   *               amount: { type: number, minimum: 0 }
   *     responses:
   *       200:
   *         description: Presupuesto guardado
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.put('/monthly-budget', validateBody(updateMonthlyBudgetSchema), controller.updateMonthlyBudget);

  /**
   * @openapi
   * /api/finance/savings-summary:
   *   get:
   *     tags: [Finance]
   *     summary: Ahorro neto calculado (ingresos - gastos reales) de un año del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: year
   *         required: true
   *         schema: { type: integer }
   *     responses:
   *       200:
   *         description: Ahorro acumulado del año hasta hoy + de este mes
   *       400:
   *         description: year inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/savings-summary', controller.getSavingsSummary);

  /**
   * @openapi
   * /api/finance/outlook:
   *   get:
   *     tags: [Finance]
   *     summary: Expected income, commitments before the next income and available money
   *     description: available and perDay are null when something is missing (listed in `missing`). status is "unavailable" until migration 040 has run. Charges due fixed expenses first.
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Outlook
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/outlook', controller.getOutlook);

  /**
   * @openapi
   * /api/finance/expected-income/confirm:
   *   post:
   *     tags: [Finance]
   *     summary: Confirm a pending expected income (records it and adds it to the wallet, once)
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [seriesKey, date]
   *             properties:
   *               seriesKey: { type: string }
   *               date: { type: string, format: date }
   *     responses:
   *       200:
   *         description: "{ alreadyConfirmed: boolean }"
   *       400:
   *         description: Not pending, other currency, or migration 040 missing
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/expected-income/confirm', validateBody(confirmExpectedIncomeSchema), controller.confirmExpectedIncome);

  /**
   * @openapi
   * /api/finance/expected-income/dismiss:
   *   post:
   *     tags: [Finance]
   *     summary: Stop expecting an income ("no llegó" or "ya no lo espero")
   *     description: occurrence skips that date only; series stops the income until it is recorded again. No money moves.
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [seriesKey, date, scope]
   *             properties:
   *               seriesKey: { type: string }
   *               date: { type: string, format: date }
   *               scope: { type: string, enum: [occurrence, series] }
   *     responses:
   *       200:
   *         description: "{ alreadyDismissed: boolean }"
   *       400:
   *         description: Not expected, or migration 043 missing
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/expected-income/dismiss', validateBody(dismissExpectedIncomeSchema), controller.dismissExpectedIncome);

  return router;
}
