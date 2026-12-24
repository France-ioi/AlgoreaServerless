import { EventEnvelope } from '../utils/lambda-eventbus-server';
import { ItemsUnlockedPayload } from '../events/items-unlocked';
import { notifyUser } from '../services/notify-user';
import { itemsUnlockedDedupeTable } from '../dbmodels/items-unlocked-dedupe';

export const ITEMS_UNLOCKED_NOTIFICATION_TYPE = 'items-unlocked';

function recipientIds(payload: ItemsUnlockedPayload): string[] {
  const recipients = payload.member_ids !== undefined
    ? [ ...new Set(payload.member_ids) ]
    : [ payload.participant_id ];

  if (payload.direct && payload.displays_unlocks === true && payload.submitter_id) {
    return recipients.filter(id => id !== payload.submitter_id);
  }
  return recipients;
}

function unlockFingerprint(payload: ItemsUnlockedPayload): string {
  const unlockedItemIds = [ ...payload.unlocked_item_ids ].sort().join(',');
  return `${payload.participant_id}#${payload.unlock_source_item_id}#${unlockedItemIds}`;
}

export async function handleItemsUnlocked(
  payload: ItemsUnlockedPayload,
  _envelope: EventEnvelope,
): Promise<void> {
  const notification = {
    notificationType: ITEMS_UNLOCKED_NOTIFICATION_TYPE,
    payload: {
      unlockSourceItemId: payload.unlock_source_item_id,
      unlockedItemIds: payload.unlocked_item_ids,
      participantId: payload.participant_id,
      direct: payload.direct,
    },
  };
  const fingerprint = unlockFingerprint(payload);

  await Promise.all(recipientIds(payload).map(async userId => {
    await notifyRecipientOnce(userId, fingerprint, notification);
  }));
}

async function notifyRecipientOnce(
  userId: string,
  fingerprint: string,
  notification: { notificationType: string, payload: Record<string, unknown> },
): Promise<void> {
  const claimed = await itemsUnlockedDedupeTable.claim(userId, fingerprint);
  // A pending or delivered claim means another delivery already owns this unlock.
  if (!claimed) return;

  try {
    await notifyUser(userId, notification);
  } catch (err) {
    await itemsUnlockedDedupeTable.release(userId, fingerprint);
    throw err;
  }
  await itemsUnlockedDedupeTable.markDelivered(userId, fingerprint);
}
