import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { ItemsUnlockedDedupe } from './items-unlocked-dedupe';
import { docClient } from '../dynamodb';
import { clearTable } from '../testutils/db';

describe('ItemsUnlockedDedupe', () => {
  let claims: ItemsUnlockedDedupe;
  const userId = '101';
  const fingerprint = '101#50#60,61';

  beforeEach(async () => {
    claims = new ItemsUnlockedDedupe(docClient);
    await clearTable();
  });

  it('lets the first claim succeed and rejects a repeat for the same user and fingerprint', async () => {
    expect(await claims.claim(userId, fingerprint)).toBe(true);
    expect(await claims.claim(userId, fingerprint)).toBe(false);
  });

  it('lets a later claim succeed after the pending claim is released', async () => {
    expect(await claims.claim(userId, fingerprint)).toBe(true);
    await claims.release(userId, fingerprint);
    expect(await claims.claim(userId, fingerprint)).toBe(true);
  });

  it('keeps claims independent across users and fingerprints', async () => {
    expect(await claims.claim(userId, fingerprint)).toBe(true);
    expect(await claims.claim('202', fingerprint)).toBe(true);
    expect(await claims.claim(userId, '101#70#80')).toBe(true);
  });

  it('reads a pending claim status and then a delivered status', async () => {
    expect(await claims.getStatus(userId, fingerprint)).toBeUndefined();
    await claims.claim(userId, fingerprint);
    expect(await claims.getStatus(userId, fingerprint)).toBe('pending');
    await claims.markDelivered(userId, fingerprint);
    expect(await claims.getStatus(userId, fingerprint)).toBe('delivered');
  });

  it('ignores a claim row whose status is not pending or delivered', async () => {
    await docClient.send(new PutCommand({
      TableName: process.env.TABLE_ITEMS_UNLOCKED_DEDUPE,
      Item: { claimId: `${userId}#${fingerprint}`, status: 'unknown' },
    }));
    expect(await claims.getStatus(userId, fingerprint)).toBeUndefined();
  });
});
