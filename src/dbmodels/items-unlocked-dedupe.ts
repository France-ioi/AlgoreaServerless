import { Table } from './table';
import { z } from 'zod';
import { docClient } from '../dynamodb';

/**
 * Duplicate `items_unlocked` deliveries come from at-least-once backend delivery.
 * EventBus handler failures do not retry. Keep the claim shorter than the
 * notification TTL so a late identical unlock can notify again after a day.
 */
export const ITEMS_UNLOCKED_DEDUPE_TTL_SECONDS = 60 * 60 * 24;

const claimStatusSchema = z.object({
  status: z.enum([ 'pending', 'delivered' ]),
});

export type ItemsUnlockedDedupeStatus = z.infer<typeof claimStatusSchema>['status'];

/**
 * Write-once claims that keep one unlock notification per user and fingerprint.
 *
 * Database schema (table: TABLE_ITEMS_UNLOCKED_DEDUPE):
 * - claimId (S): partition key — `${userId}#${fingerprint}`
 * - status: `pending` while notify is in flight, then `delivered`
 * - ttl: auto-deletion one day after the claim (seconds since epoch)
 */
export class ItemsUnlockedDedupe extends Table {
  protected override readonly pkAttribute = 'claimId';

  constructor(db: typeof docClient) {
    super(db, 'TABLE_ITEMS_UNLOCKED_DEDUPE');
  }

  /**
   * Claim a write-once row for one user and unlock fingerprint.
   * Returns true when this caller owns the claim.
   */
  async claim(userId: string, fingerprint: string): Promise<boolean> {
    return this.insertIfNotExists({
      claimId: claimId(userId, fingerprint),
      status: 'pending',
      ttl: Math.floor(Date.now() / 1000) + ITEMS_UNLOCKED_DEDUPE_TTL_SECONDS,
    });
  }

  async getStatus(userId: string, fingerprint: string): Promise<ItemsUnlockedDedupeStatus | undefined> {
    const results = await this.query({
      pk: claimId(userId, fingerprint),
      projectionAttributes: [ 'status' ],
      limit: 1,
    });
    if (results.length === 0) return undefined;
    const parsed = claimStatusSchema.safeParse(results[0]);
    if (!parsed.success) return undefined;
    return parsed.data.status;
  }

  async markDelivered(userId: string, fingerprint: string): Promise<void> {
    await this.sqlWrite({
      query: `UPDATE "${this.tableName}" SET status = ? WHERE claimId = ?`,
      params: [ 'delivered', claimId(userId, fingerprint) ],
    });
  }

  /**
   * Drop a pending claim so a later delivery can notify after `notifyUser` failed.
   */
  async release(userId: string, fingerprint: string): Promise<void> {
    await this.sqlWrite({
      query: `DELETE FROM "${this.tableName}" WHERE claimId = ?`,
      params: [ claimId(userId, fingerprint) ],
    });
  }
}

function claimId(userId: string, fingerprint: string): string {
  return `${userId}#${fingerprint}`;
}

/** Singleton instance for use across the application */
export const itemsUnlockedDedupeTable = new ItemsUnlockedDedupe(docClient);
