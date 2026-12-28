import { z } from 'zod';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM');

export const startActivityTimerSchema = z.object({ activityId: z.string().uuid(), date, time });

export const stopActivityTimerSchema = z.object({ date, time });
