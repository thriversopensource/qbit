import { z } from 'zod';

/** Asks for matches that finished before this moment. Anything unreadable means the first page. */
export const historyQuerySchema = z.object({ before: z.coerce.date().optional().catch(undefined) });
