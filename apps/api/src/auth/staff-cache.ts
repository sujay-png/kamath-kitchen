import { Injectable } from '@nestjs/common';
import type { StaffPrincipal } from './auth.types.js';

const TTL_MS = 60_000;

/** Short-lived cache of userId → staff principal, so the guard doesn't query on every request. */
@Injectable()
export class StaffCache {
  private readonly map = new Map<string, { staff: StaffPrincipal; at: number }>();

  get(userId: string): StaffPrincipal | undefined {
    const hit = this.map.get(userId);
    if (!hit) return undefined;
    if (Date.now() - hit.at > TTL_MS) {
      this.map.delete(userId);
      return undefined;
    }
    return hit.staff;
  }

  set(userId: string, staff: StaffPrincipal): void {
    this.map.set(userId, { staff, at: Date.now() });
  }

  /** Call after changing a staff member's role or access so it applies immediately. */
  invalidate(userId: string | null | undefined): void {
    if (userId) this.map.delete(userId);
  }
}
