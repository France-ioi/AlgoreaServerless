import { EventEnvelope } from '../utils/lambda-eventbus-server';
import { ItemsUnlockedPayload } from '../events/items-unlocked';
import { notifyUser } from '../services/notify-user';
import { notificationsTable } from '../dbmodels/notifications';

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
  const claimed = await notificationsTable.claimItemsUnlockedDedupe(userId, fingerprint);
  if (!claimed) {
    const status = await notificationsTable.getItemsUnlockedDedupeStatus(userId, fingerprint);
    if (status === 'delivered') return;
    if (await notificationsTable.hasItemsUnlockedNotification(userId, notification.payload)) {
      await notificationsTable.markItemsUnlockedDedupeDelivered(userId, fingerprint);
      return;
    }
  }

  await notifyUser(userId, notification);
  await notificationsTable.markItemsUnlockedDedupeDelivered(userId, fingerprint);
}
