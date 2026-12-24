import { z } from 'zod';
import { defineEvent } from '../utils/lambda-eventbus-server';

const itemsUnlockedPayloadSchema = z.object({
  participant_id: z.string(),
  unlock_source_item_id: z.string(),
  unlocked_item_ids: z.array(z.string()),
  // true: unlock of the graded item; false: unlock caused by an ancestor
  direct: z.boolean(),
  submitter_id: z.string().nullable().optional(),
  displays_unlocks: z.boolean().optional(),
  answer_id: z.string().optional(),
  attempt_id: z.string().optional(),
  // when participant is a team, we notify team members
  member_ids: z.array(z.string()).optional(),
});

export type ItemsUnlockedPayload = z.infer<typeof itemsUnlockedPayloadSchema>;

export const itemsUnlockedEvent = defineEvent('items_unlocked', itemsUnlockedPayloadSchema);
