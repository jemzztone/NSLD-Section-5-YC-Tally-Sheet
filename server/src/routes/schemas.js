import { z } from 'zod';
import { badRequest } from '../middleware/errors.js';

export const idParam = (value, what = 'id') => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw badRequest(`Invalid ${what}`);
  return n;
};

const text = (max) => z.string().trim().max(max);

const rankPointsSchema = z.record(
  z.string().regex(/^[1-9]\d{0,1}$/, 'Rank key must be a positive whole number (1–99)'),
  z.number().finite().nonnegative().max(10000),
);

export const competitionCreate = z.object({
  name: text(160).min(1, 'Name is required'),
  description: text(2000).optional().default(''),
  category: text(120).optional().default(''),
  entryType: z.enum(['individual', 'group']),
  scope: z.enum(['team', 'church']).optional().default('team'),
  rankPoints: rankPointsSchema.optional().default({}),
});

export const competitionUpdate = z.object({
  name: text(160).min(1, 'Name is required').optional(),
  description: text(2000).optional(),
  category: text(120).optional(),
  entryType: z.enum(['individual', 'group']).optional(),
  scope: z.enum(['team', 'church']).optional(),
  rankPoints: rankPointsSchema.optional(),
  rankingOrder: z.enum(['desc', 'asc']).optional(),
  tieBreakMode: z.enum(['shared', 'criteria']).optional(),
  tieBreakCriteria: z.array(z.number().int().positive()).max(50).optional(),
  decimalPlaces: z.number().int().min(0).max(4).optional(),
}).strict();

const score = z.number().finite().nonnegative().max(999_999.9999)
  .refine((v) => Number.isInteger(Math.round(v * 10000)) && Math.abs(v * 10000 - Math.round(v * 10000)) < 1e-6, 'Use at most 4 decimal places');

export const criterionInput = z.object({
  name: text(120).min(1, 'Criterion name is required'),
  description: text(1000).optional().default(''),
  maxScore: score.refine((v) => v > 0, 'Maximum score must be greater than 0'),
  weight: z.number().finite().min(0).max(100).nullable().optional().default(null),
});

export const criterionUpdate = z.object({
  name: text(120).min(1, 'Criterion name is required').optional(),
  description: text(1000).optional(),
  maxScore: score.refine((v) => v > 0, 'Maximum score must be greater than 0').optional(),
  weight: z.number().finite().min(0).max(100).nullable().optional(),
}).strict();

export const orderInput = z.object({ ids: z.array(z.number().int().positive()).max(1000) });

export const judgeCountInput = z.object({ count: z.number().int().min(1, 'At least 1 judge').max(50, 'At most 50 judges') });
export const judgeUpdate = z.object({ name: text(120) });

export const contestantInput = z.object({
  name: text(160).min(1, 'Name is required'),
  affiliation: text(160).optional().default(''),
  teamId: z.number().int().positive().nullable().optional().default(null),
});
export const contestantUpdate = z.object({
  name: text(160).min(1, 'Name is required').optional(),
  affiliation: text(160).optional(),
  teamId: z.number().int().positive().nullable().optional(),
}).strict();
export const contestantBulk = z.object({ entries: z.array(contestantInput).min(1).max(500) });

export const formulaInput = z.object({
  formula: z.string().max(2000),
  mode: z.enum(['builder', 'manual']).optional(),
});

export const confirmInput = z.object({ confirm: z.literal(true, { message: 'Confirmation is required' }) });

export const scoreEntries = z.object({
  entries: z.array(z.object({
    contestantId: z.number().int().positive(),
    criterionId: z.number().int().positive(),
    value: score.nullable(),
  })).min(1).max(5000),
});
