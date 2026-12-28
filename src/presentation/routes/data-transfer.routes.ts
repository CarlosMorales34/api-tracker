import express, { ErrorRequestHandler, RequestHandler, Router } from 'express';
import { DataTransferController } from '../controllers/data-transfer.controller';

const IMPORT_BODY_LIMIT = '20mb';

// A large file takes longer than the API's usual request timeout.
const noTimeout: RequestHandler = (req, _res, next) => {
  req.clearTimeout?.();
  next();
};

const bodyErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ message: 'El archivo es demasiado grande (máximo 20 MB).' });
  } else if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'El archivo no es un JSON válido.' });
  } else {
    next(error);
  }
};

/**
 * @openapi
 * components:
 *   schemas:
 *     UserDataExport:
 *       type: object
 *       required: [app, version, tables]
 *       properties:
 *         app: { type: string, enum: [vitalis] }
 *         version: { type: integer, enum: [1] }
 *         exportedAt: { type: string, format: date-time }
 *         tables:
 *           type: object
 *           description: Rows per table. Money, dates and JSON fields are strings, exactly as stored.
 *           additionalProperties:
 *             type: array
 *             items: { type: object }
 * /api/data/export:
 *   get:
 *     tags: [Data]
 *     summary: Every record of the authenticated user, without credentials
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: The export file
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/UserDataExport' }
 *       401: { description: Unauthorized }
 * /api/data/import:
 *   post:
 *     tags: [Data]
 *     summary: Add the records of an export that are missing
 *     description: >
 *       Never updates nor deletes, and does not move balances of existing accounts. Every record
 *       becomes the authenticated user's; ids taken by another account are replaced. All or nothing.
 *       The body may be sent with `Content-Encoding: gzip`; the limit applies once inflated.
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UserDataExport' }
 *     responses:
 *       200:
 *         description: How many records were added and skipped
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 added: { type: integer }
 *                 skipped: { type: integer }
 *                 tables: { type: object }
 *       400: { description: The file is not valid; nothing was imported }
 *       401: { description: Unauthorized }
 *       413: { description: The file is larger than 20 MB }
 */
export function dataTransferRoutes(controller: DataTransferController, authenticate: RequestHandler): Router {
  const router = Router();
  router.get('/export', authenticate, controller.export);
  // The body is read only after the user is known.
  router.post('/import', authenticate, noTimeout, express.json({ limit: IMPORT_BODY_LIMIT }), controller.import, bodyErrors);
  return router;
}
