import { Router, RequestHandler } from 'express';
import { ExpensesController } from '../controllers/expenses.controller';
import { IdempotencyRepository } from '../../domain/repositories/idempotency.repository';
import { idempotency } from '../middlewares/idempotency.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import {
  createDailyExpenseSchema,
  createExpenseCategorySchema,
  createFixedMonthlyExpenseSchema,
  renameExpenseCategorySchema,
  updateDailyExpenseSchema,
  updateFixedMonthlyExpenseSchema,
} from '../validators/expenses.validators';

const CREATE_DAILY_EXPENSE_ROUTE = 'expenses-daily:create';
const CREATE_FIXED_EXPENSE_ROUTE = 'expenses-fixed:create';
const CREATE_EXPENSE_CATEGORY_ROUTE = 'expenses-categories:create';

/**
 * @openapi
 * components:
 *   schemas:
 *     DailyExpense:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *         amount: { type: number }
 *         expenseDate: { type: string, format: date }
 *         categoryId:
 *           type: string
 *           format: uuid
 *           nullable: true
 *           description: null = Sin categoría.
 *     ExpenseCategory:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *     FixedMonthlyExpense:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         name: { type: string }
 *         amount: { type: number }
 *         dayOfMonth:
 *           type: integer
 *           nullable: true
 *           description: Día del mes (1-31) en que se cobra este gasto fijo.
 *         description: { type: string, nullable: true }
 *     ExpensesSummary:
 *       type: object
 *       properties:
 *         monthIncome: { type: number }
 *         monthDailyTotal: { type: number }
 *         fixedTotal: { type: number }
 *         monthExpenseTotal: { type: number }
 *         sobrante: { type: number }
 *         weekTotal: { type: number }
 *         currency: { type: string, enum: [MXN, USD] }
 */
export function expensesRoutes(
  controller: ExpensesController,
  authenticateMiddleware: RequestHandler,
  idempotencyRepository: IdempotencyRepository,
): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  /**
   * @openapi
   * /api/expenses/daily:
   *   get:
   *     tags: [Expenses]
   *     summary: Listar gastos diarios del usuario autenticado para una fecha (default hoy)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: date
   *         required: false
   *         schema: { type: string, format: date }
   *     responses:
   *       200:
   *         description: Gastos diarios de la fecha
   *         content:
   *           application/json:
   *             schema: { type: array, items: { $ref: '#/components/schemas/DailyExpense' } }
   *       400:
   *         description: date inválida
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/daily', controller.listDaily);

  /**
   * @openapi
   * /api/expenses/daily/recent:
   *   get:
   *     tags: [Expenses]
   *     summary: Conceptos usados recientemente, con su último monto y categoría
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       200:
   *         description: Hasta 30 conceptos distintos, del más reciente al más antiguo
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/daily/recent', controller.listRecentConcepts);

  /**
   * @openapi
   * /api/expenses/daily:
   *   post:
   *     tags: [Expenses]
   *     summary: Crear un gasto diario del usuario autenticado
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
   *             required: [name, amount, expenseDate]
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *               expenseDate: { type: string, format: date }
   *               categoryId: { type: string, format: uuid, nullable: true }
   *     responses:
   *       201:
   *         description: Gasto diario creado
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/DailyExpense' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: categoryId no existe o no pertenece al usuario autenticado
   */
  router.post(
    '/daily',
    idempotency(idempotencyRepository, CREATE_DAILY_EXPENSE_ROUTE),
    validateBody(createDailyExpenseSchema),
    controller.createDaily,
  );

  /**
   * @openapi
   * /api/expenses/daily/{id}:
   *   patch:
   *     tags: [Expenses]
   *     summary: Actualizar name/amount/categoryId de un gasto diario propio del usuario autenticado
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
   *               categoryId: { type: string, format: uuid, nullable: true }
   *     responses:
   *       200:
   *         description: Gasto diario actualizado
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/DailyExpense' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id o categoryId no existe o no pertenece al usuario autenticado
   */
  router.patch('/daily/:id', validateBody(updateDailyExpenseSchema), controller.updateDaily);

  /**
   * @openapi
   * /api/expenses/daily/{id}:
   *   delete:
   *     tags: [Expenses]
   *     summary: Eliminar un gasto diario propio del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Gasto diario eliminado
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/daily/:id', controller.deleteDaily);

  /**
   * @openapi
   * /api/expenses/fixed:
   *   get:
   *     tags: [Expenses]
   *     summary: Listar gastos fijos mensuales del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Gastos fijos del usuario
   *         content:
   *           application/json:
   *             schema: { type: array, items: { $ref: '#/components/schemas/FixedMonthlyExpense' } }
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/fixed', controller.listFixed);

  /**
   * @openapi
   * /api/expenses/fixed:
   *   post:
   *     tags: [Expenses]
   *     summary: Crear un gasto fijo mensual del usuario autenticado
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
   *             required: [name, amount, dayOfMonth]
   *             properties:
   *               name: { type: string, maxLength: 150 }
   *               amount: { type: number, exclusiveMinimum: 0 }
   *               dayOfMonth: { type: integer, minimum: 1, maximum: 31 }
   *               description: { type: string, maxLength: 280, nullable: true }
   *     responses:
   *       201:
   *         description: Gasto fijo creado
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/FixedMonthlyExpense' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post(
    '/fixed',
    idempotency(idempotencyRepository, CREATE_FIXED_EXPENSE_ROUTE),
    validateBody(createFixedMonthlyExpenseSchema),
    controller.createFixed,
  );

  /**
   * @openapi
   * /api/expenses/fixed/{id}:
   *   patch:
   *     tags: [Expenses]
   *     summary: Actualizar name/amount de un gasto fijo propio del usuario autenticado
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
   *               dayOfMonth: { type: integer, minimum: 1, maximum: 31, nullable: true }
   *               description: { type: string, maxLength: 280, nullable: true }
   *     responses:
   *       200:
   *         description: Gasto fijo actualizado
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/FixedMonthlyExpense' }
   *       400:
   *         description: Body inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.patch('/fixed/:id', validateBody(updateFixedMonthlyExpenseSchema), controller.updateFixed);

  /**
   * @openapi
   * /api/expenses/fixed/{id}:
   *   delete:
   *     tags: [Expenses]
   *     summary: Eliminar un gasto fijo propio del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Gasto fijo eliminado
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/fixed/:id', controller.deleteFixed);

  /**
   * @openapi
   * /api/expenses/summary:
   *   get:
   *     tags: [Expenses]
   *     summary: Resumen de gastos del mes/semana que contiene una fecha (default hoy)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: date
   *         required: false
   *         schema: { type: string, format: date }
   *     responses:
   *       200:
   *         description: Resumen de gastos
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ExpensesSummary' }
   *       400:
   *         description: date inválida
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/summary', controller.getSummary);

  /**
   * @openapi
   * /api/expenses/categories:
   *   get:
   *     tags: [Expenses]
   *     summary: Listar las categorías de gasto del usuario autenticado
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Categorías; available = false si falta la migración 042
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 available: { type: boolean }
   *                 categories: { type: array, items: { $ref: '#/components/schemas/ExpenseCategory' } }
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/categories', controller.categories.list);

  /**
   * @openapi
   * /api/expenses/categories:
   *   post:
   *     tags: [Expenses]
   *     summary: Crear una categoría de gasto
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
   *             required: [name]
   *             properties:
   *               name: { type: string, maxLength: 60 }
   *     responses:
   *       201:
   *         description: Categoría creada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ExpenseCategory' }
   *       400:
   *         description: Nombre inválido, o falta la migración 042
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       409:
   *         description: Ya existe una categoría con ese nombre
   */
  router.post(
    '/categories',
    idempotency(idempotencyRepository, CREATE_EXPENSE_CATEGORY_ROUTE),
    validateBody(createExpenseCategorySchema),
    controller.categories.create,
  );

  /**
   * @openapi
   * /api/expenses/categories/{id}:
   *   patch:
   *     tags: [Expenses]
   *     summary: Renombrar una categoría de gasto propia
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
   *             required: [name]
   *             properties:
   *               name: { type: string, maxLength: 60 }
   *     responses:
   *       200:
   *         description: Categoría renombrada
   *         content:
   *           application/json:
   *             schema: { $ref: '#/components/schemas/ExpenseCategory' }
   *       400:
   *         description: Nombre inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   *       409:
   *         description: Ya existe una categoría con ese nombre
   */
  router.patch('/categories/:id', validateBody(renameExpenseCategorySchema), controller.categories.rename);

  /**
   * @openapi
   * /api/expenses/categories/{id}:
   *   delete:
   *     tags: [Expenses]
   *     summary: Eliminar una categoría propia (sus gastos quedan "Sin categoría")
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string, format: uuid }
   *     responses:
   *       204:
   *         description: Categoría eliminada
   *       401:
   *         description: Access token faltante, inválido o expirado
   *       404:
   *         description: id no existe o no pertenece al usuario autenticado
   */
  router.delete('/categories/:id', controller.categories.remove);

  /**
   * @openapi
   * /api/expenses/by-category:
   *   get:
   *     tags: [Expenses]
   *     summary: Gastos diarios de un mes agrupados por categoría (default mes actual)
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: month
   *         required: false
   *         schema: { type: string, example: '2026-12' }
   *     responses:
   *       200:
   *         description: Total del mes y total por categoría, de mayor a menor
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 month: { type: string }
   *                 total: { type: number }
   *                 categories:
   *                   type: array
   *                   items:
   *                     type: object
   *                     properties:
   *                       categoryId: { type: string, format: uuid, nullable: true }
   *                       name: { type: string }
   *                       total: { type: number }
   *       400:
   *         description: month inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/by-category', controller.categories.spending);

  /**
   * @openapi
   * /api/expenses/trend:
   *   get:
   *     tags: [Expenses]
   *     summary: Ingresos vs gastos por mes, terminando en el mes actual
   *     description: >
   *       El mes actual usa la misma fórmula que Finanzas e Inicio. Los meses
   *       pasados suman gastos diarios, programados cobrados e interés de deuda.
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: months
   *         required: false
   *         schema: { type: integer, minimum: 1, maximum: 12, default: 6 }
   *     responses:
   *       200:
   *         description: Meses en orden cronológico
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 months:
   *                   type: array
   *                   items:
   *                     type: object
   *                     properties:
   *                       month: { type: string }
   *                       income: { type: number }
   *                       expense: { type: number }
   *       400:
   *         description: months inválido
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/trend', controller.categories.trend);

  return router;
}
