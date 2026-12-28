// The muscle groups an exercise can be classified in, in the order they are listed.
export const MUSCLE_GROUPS = ['Pecho', 'Espalda', 'Hombros', 'Bíceps', 'Tríceps', 'Piernas', 'Glúteos', 'Core', 'Otro'] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
