import { Router, RequestHandler } from 'express';
import { ActivityTimerController } from '../controllers/activity-timer.controller';
import { validateBody } from '../middlewares/validate.middleware';
import { startActivityTimerSchema, stopActivityTimerSchema } from '../validators/activity-timer.validators';

export function activityTimerRoutes(controller: ActivityTimerController, authenticateMiddleware: RequestHandler): Router {
  const router = Router();
  router.use(authenticateMiddleware);

  /**
   * @openapi
   * /api/activity-timer:
   *   get:
   *     tags: [Activities]
   *     summary: Cronómetro en curso (available=false sin la migración 045)
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       200:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.get('/', controller.get);

  /**
   * @openapi
   * /api/activity-timer:
   *   post:
   *     tags: [Activities]
   *     summary: Inicia el cronómetro de una actividad; solo uno a la vez
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       201:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/', validateBody(startActivityTimerSchema), controller.start);

  /**
   * @openapi
   * /api/activity-timer/stop:
   *   post:
   *     tags: [Activities]
   *     summary: Detiene el cronómetro y guarda el horario, partido a medianoche
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.post('/stop', validateBody(stopActivityTimerSchema), controller.stop);

  /**
   * @openapi
   * /api/activity-timer:
   *   delete:
   *     tags: [Activities]
   *     summary: Descarta el cronómetro sin guardar
   *     security: [{ bearerAuth: [] }]
   *     responses:
   *       204:
   *         description: OK
   *       401:
   *         description: Access token faltante, inválido o expirado
   */
  router.delete('/', controller.cancel);

  return router;
}
