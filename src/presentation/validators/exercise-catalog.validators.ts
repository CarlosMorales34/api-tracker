import { z } from 'zod';
import { MUSCLE_GROUPS } from '../../shared/utils/muscle-groups';

// null removes the classification.
export const muscleGroupSchema = z.object({ muscleGroup: z.enum(MUSCLE_GROUPS).nullable() });
