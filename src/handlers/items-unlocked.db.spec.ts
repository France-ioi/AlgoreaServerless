import { clearTable } from '../testutils/db';

const mockSend = jest.fn();

jest.mock('../websocket-client', () => ({
  ...jest.requireActual('../websocket-client'),
  wsClient: { send: mockSend },
}));

import { handleItemsUnlocked } from './items-unlocked';
import { ItemsUnlockedPayload } from '../events/items-unlocked';
import { EventEnvelope } from '../utils/lambda-eventbus-server';
import { Notifications, notificationsTable } from '../dbmodels/notifications';
import { UserConnections } from '../dbmodels/user-connections';
import { docClient } from '../dynamodb';
import { NotificationAction } from '../ws-messages';

function createMockPayload(overrides?: Partial<ItemsUnlockedPayload>): ItemsUnlockedPayload {
  return {
    participant_id: '101',
    unlock_source_item_id: '50',
    unlocked_item_ids: [ '60', '61' ],
    direct: true,
    submitter_id: '101',
    displays_unlocks: false,
    answer_id: '123',
    attempt_id: '0',
    ...overrides,
  };
}

function createMockEnvelope(payload: unknown = createMockPayload()): EventEnvelope {
  return {
    version: '1.0',
    type: 'items_unlocked',
    source_app: 'algoreabackend',
    instance: 'dev',
    time: '2026-01-23T14:36:20.392285135Z',
    request_id: 'test-request-unlock-1',
    payload,
  };
}

// Valid base64 connectionIds (first byte must be non-zero for number encoding round-trip)
const connUser = 'AQ==';

describe('handleItemsUnlocked', () => {
  let notifications: Notifications;
  let userConnections: UserConnections;

  beforeEach(async () => {
    notifications = new Notifications(docClient);
    userConnections = new UserConnections(docClient);
    await clearTable();
    jest.clearAllMocks();
    mockSend.mockImplementation((connectionIds) =>
      Promise.resolve(connectionIds.map((id: string) => ({ success: true, connectionId: id }))));
  });

  it('stores an items-unlocked notification for a user participant', async () => {
    const payload = createMockPayload();
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    const stored = await notifications.getNotifications('101', 10);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.notificationType).toBe('items-unlocked');
    expect(stored[0]?.payload).toEqual({
      unlockSourceItemId: '50',
      unlockedItemIds: [ '60', '61' ],
      participantId: '101',
      direct: true,
    });
  });

  it('pushes notification.new to a connected user participant', async () => {
    await userConnections.insert(connUser, '101');

    const payload = createMockPayload();
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    const stored = await notifications.getNotifications('101', 10);
    expect(stored).toHaveLength(1);

    expect(mockSend).toHaveBeenCalledWith(
      [ connUser ],
      expect.objectContaining({
        action: NotificationAction.New,
        notification: {
          sk: stored[0]?.sk,
          notificationType: 'items-unlocked',
          payload: {
            unlockSourceItemId: '50',
            unlockedItemIds: [ '60', '61' ],
            participantId: '101',
            direct: true,
          },
        },
      }),
    );
  });

  it('notifies every current member of a team participant', async () => {
    const payload = createMockPayload({
      participant_id: '900',
      submitter_id: '201',
      member_ids: [ '201', '202', '203' ],
    });
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    expect(await notifications.getNotifications('900', 10)).toHaveLength(0);
    for (const memberId of [ '201', '202', '203' ]) {
      const stored = await notifications.getNotifications(memberId, 10);
      expect(stored).toHaveLength(1);
      expect(stored[0]?.notificationType).toBe('items-unlocked');
      expect(stored[0]?.payload).toEqual({
        unlockSourceItemId: '50',
        unlockedItemIds: [ '60', '61' ],
        participantId: '900',
        direct: true,
      });
    }
  });

  it('excludes the submitter from a direct unlock when displays-unlocks is true', async () => {
    const payload = createMockPayload({
      participant_id: '900',
      submitter_id: '201',
      displays_unlocks: true,
      member_ids: [ '201', '202', '203' ],
    });
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    expect(await notifications.getNotifications('201', 10)).toHaveLength(0);
    expect(await notifications.getNotifications('202', 10)).toHaveLength(1);
    expect(await notifications.getNotifications('203', 10)).toHaveLength(1);
  });

  it('does not notify a user participant who already saw a direct unlock', async () => {
    const payload = createMockPayload({ displays_unlocks: true });
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    expect(await notifications.getNotifications('101', 10)).toHaveLength(0);
  });

  it('notifies every recipient of a propagated unlock, including the submitter', async () => {
    const payload = createMockPayload({
      participant_id: '900',
      direct: false,
      submitter_id: null,
      displays_unlocks: true,
      member_ids: [ '201', '202' ],
    });
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    expect(await notifications.getNotifications('201', 10)).toHaveLength(1);
    expect(await notifications.getNotifications('202', 10)).toHaveLength(1);
    const stored = await notifications.getNotifications('201', 10);
    expect(stored[0]?.payload).toEqual({
      unlockSourceItemId: '50',
      unlockedItemIds: [ '60', '61' ],
      participantId: '900',
      direct: false,
    });
  });

  it('notifies nobody when member_ids is present and empty', async () => {
    const payload = createMockPayload({
      participant_id: '900',
      member_ids: [],
    });
    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    expect(await notifications.getNotifications('900', 10)).toHaveLength(0);
  });

  it('notifies the user participant when member_ids is absent', async () => {
    const payload = createMockPayload();
    expect(payload.member_ids).toBeUndefined();

    await handleItemsUnlocked(payload, createMockEnvelope(payload));

    const stored = await notifications.getNotifications('101', 10);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.payload.participantId).toBe('101');
  });

  it('creates no duplicate notification when the same event is delivered twice', async () => {
    await userConnections.insert(connUser, '101');
    const payload = createMockPayload();
    const envelope = createMockEnvelope(payload);

    await handleItemsUnlocked(payload, envelope);
    await handleItemsUnlocked(payload, envelope);

    expect(await notifications.getNotifications('101', 10)).toHaveLength(1);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('creates no duplicate notification when the same event is delivered concurrently', async () => {
    await userConnections.insert(connUser, '101');
    const payload = createMockPayload();
    const envelope = createMockEnvelope(payload);
    const originalInsert = notifications.insertWithSk.bind(notifications);
    jest.spyOn(notificationsTable, 'insertWithSk').mockImplementation(async (userId, sk, notification) => {
      // Hold the write so a second delivery can observe the in-flight claim.
      await new Promise(resolve => setTimeout(resolve, 80));
      return originalInsert(userId, sk, notification);
    });

    await Promise.all([
      handleItemsUnlocked(payload, envelope),
      handleItemsUnlocked(payload, envelope),
    ]);

    expect(await notifications.getNotifications('101', 10)).toHaveLength(1);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('delivers the notification on retry after the first notify failed', async () => {
    const payload = createMockPayload();
    const envelope = createMockEnvelope(payload);
    const insert = jest.spyOn(notificationsTable, 'insertWithSk').mockRejectedValueOnce(new Error('notify write failed'));

    await expect(handleItemsUnlocked(payload, envelope)).rejects.toThrow('notify write failed');
    expect(await notifications.getNotifications('101', 10)).toHaveLength(0);

    insert.mockRestore();
    await handleItemsUnlocked(payload, envelope);

    expect(await notifications.getNotifications('101', 10)).toHaveLength(1);
  });

  it('stores a second notification when a different unlock arrives for the same user', async () => {
    const first = createMockPayload();
    const second = createMockPayload({
      unlock_source_item_id: '70',
      unlocked_item_ids: [ '80' ],
    });

    await handleItemsUnlocked(first, createMockEnvelope(first));
    await handleItemsUnlocked(second, createMockEnvelope(second));

    const stored = await notifications.getNotifications('101', 10);
    expect(stored).toHaveLength(2);
    expect(stored.map(n => n.payload.unlockSourceItemId).sort()).toEqual([ '50', '70' ]);
  });
});
