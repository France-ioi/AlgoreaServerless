import { EventEnvelope } from '../utils/lambda-eventbus-server';
import { ItemsUnlockedPayload } from '../events/items-unlocked';
import { notifyUsers } from '../services/notify-user';

export const ITEMS_UNLOCKED_NOTIFICATION_TYPE = 'items.unlocked';

function recipientIds(payload: ItemsUnlockedPayload): string[] {
  const recipients = payload.member_ids !== undefined
    ? [ ...new Set(payload.member_ids) ]
    : [ payload.participant_id ];

  if (payload.direct && payload.displays_unlocks === true && payload.submitter_id) {
    return recipients.filter(id => id !== payload.submitter_id);
  }
  return recipients;
}

export async function handleItemsUnlocked(
  payload: ItemsUnlockedPayload,
  _envelope: EventEnvelope,
): Promise<void> {
  await notifyUsers(recipientIds(payload), {
    notificationType: ITEMS_UNLOCKED_NOTIFICATION_TYPE,
    payload: {
      unlockSourceItemId: payload.unlock_source_item_id,
      unlockedItemIds: payload.unlocked_item_ids,
      participantId: payload.participant_id,
      direct: payload.direct,
    },
  });
}
