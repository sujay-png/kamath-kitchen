import { describe, expect, it } from 'vitest';
import {
  ACTION_LABEL,
  ORDER_ACTIONS,
  STATUS_LABEL,
  STATUS_TIMESTAMP,
  availableActions,
  checkTransition,
  financialYear,
  formatInvoiceNumber,
  primaryAction,
} from './order-machine.js';
import { ORDER_STATUSES, type FulfilmentType, type OrderStatus } from './order-status.js';

const o = (status: OrderStatus, fulfilment: FulfilmentType = 'delivery') => ({
  status,
  fulfilment,
});

describe('order state machine', () => {
  it('walks a delivery order to delivered', () => {
    expect(checkTransition(o('new'), 'accept')).toEqual({ ok: true, to: 'preparing' });
    expect(checkTransition(o('preparing'), 'mark_ready')).toEqual({ ok: true, to: 'ready' });
    expect(checkTransition(o('ready'), 'dispatch')).toEqual({ ok: true, to: 'out_for_delivery' });
    expect(checkTransition(o('out_for_delivery'), 'deliver')).toEqual({
      ok: true,
      to: 'delivered',
    });
  });

  it('hands over pickup and dine-in orders instead of dispatching', () => {
    expect(checkTransition(o('ready', 'pickup'), 'hand_over')).toEqual({
      ok: true,
      to: 'picked_up',
    });
    expect(checkTransition(o('ready', 'dine_in'), 'hand_over')).toEqual({
      ok: true,
      to: 'picked_up',
    });
    expect(checkTransition(o('ready', 'pickup'), 'dispatch')).toEqual({
      ok: false,
      reason: 'wrong_fulfilment',
    });
    expect(checkTransition(o('ready', 'delivery'), 'hand_over')).toEqual({
      ok: false,
      reason: 'wrong_fulfilment',
    });
  });

  it('allows cancelling only before the food leaves', () => {
    for (const s of ['new', 'preparing', 'ready'] as const)
      expect(checkTransition(o(s), 'cancel').ok).toBe(true);
    for (const s of ['out_for_delivery', 'delivered', 'picked_up', 'cancelled'] as const) {
      expect(checkTransition(o(s), 'cancel')).toEqual({ ok: false, reason: 'wrong_status' });
    }
  });

  it('never moves backwards or out of a finished order', () => {
    for (const s of ['delivered', 'picked_up', 'cancelled'] as const) {
      expect(availableActions(o(s))).toEqual([]);
      expect(primaryAction(o(s))).toBeNull();
    }
    expect(checkTransition(o('ready'), 'accept').ok).toBe(false);
  });

  it('puts the forward step first and cancel last', () => {
    expect(availableActions(o('new'))).toEqual(['accept', 'cancel']);
    expect(availableActions(o('ready', 'pickup'))).toEqual(['hand_over', 'cancel']);
    expect(primaryAction(o('out_for_delivery'))).toBe('deliver');
  });

  it('has a label for every action and status, and stamps every target status', () => {
    for (const a of ORDER_ACTIONS) expect(ACTION_LABEL[a]).toBeTruthy();
    for (const s of ORDER_STATUSES) expect(STATUS_LABEL[s]).toBeTruthy();
    expect(Object.keys(STATUS_TIMESTAMP).sort()).toEqual(
      ['cancelled', 'delivered', 'out_for_delivery', 'picked_up', 'preparing', 'ready'].sort(),
    );
  });
});

describe('invoice numbering', () => {
  it('uses the Indian financial year in IST', () => {
    expect(financialYear(new Date('2026-12-01T10:00:00Z'))).toBe('2627');
    expect(financialYear(new Date('2027-03-31T18:00:00Z'))).toBe('2627'); // 23:30 IST, 31 Mar
    expect(financialYear(new Date('2027-03-31T18:40:00Z'))).toBe('2728'); // 00:10 IST, 1 Apr
    expect(financialYear(new Date('2099-06-01T00:00:00Z'))).toBe('9900');
  });
  it('pads the running number', () => {
    expect(formatInvoiceNumber('KFE', '2627', 42)).toBe('KFE-2627-00042');
  });
});
