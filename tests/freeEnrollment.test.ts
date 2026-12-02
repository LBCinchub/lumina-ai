// Free-plan open-enrollment overlay: before/at the cutoff, a brand-new free
// user, an existing free user, a paying user, staff, and the guarantee that
// nothing is granted beyond Free and no input record is ever modified.
import { test, expect } from 'vitest';
import {
  FREE_ENROLLMENT,
  enrollmentWindow,
  canonicalIsPaid,
  resolveEnrollment,
  publicEnrollmentStatus,
  FREE_ENTITLEMENTS,
} from '../base44/shared/enrollmentPolicy.ts';
import { planAtLeast } from '../base44/shared/tiers.ts';

const CUTOFF = Date.parse('2027-01-01T05:00:00.000Z'); // start of 1 Jan 2027, America/Toronto
const BEFORE = Date.parse('2026-12-31T23:59:59.000Z');
const AT = CUTOFF;
const AFTER = Date.parse('2027-01-02T00:00:00.000Z');

const regular = { email: 'member@example.com', role: 'user' };
const admin = { email: 'staff@example.com', role: 'admin' };
const founder = { email: 'owner@lbc-hub.com', role: 'admin' };

const freeSub = { plan: 'free', subscription_status: 'free' };
const ultraSub = (expires = '2027-06-01T00:00:00.000Z') => ({
  plan: 'ultra', subscription_status: 'active', subscription_expires_at: expires,
});
const expiredUltra = { plan: 'ultra', subscription_status: 'active', subscription_expires_at: '2026-11-01T00:00:00.000Z' };
const inactiveUltra = { plan: 'ultra', subscription_status: 'inactive' };

test('window is open before the cutoff and closed at it', () => {
  expect(enrollmentWindow(CUTOFF - 1000).open).toBe(true);
  expect(enrollmentWindow(CUTOFF - 1).open).toBe(true);
  expect(enrollmentWindow(CUTOFF).open).toBe(false);
  expect(enrollmentWindow(CUTOFF).ended).toBe(true);
  expect(enrollmentWindow(CUTOFF + 86400000).ended).toBe(true);
});

test('before the cutoff a brand-new regular user is enrolled on the existing Free plan', () => {
  const r = resolveEnrollment({ user: { email: 'new@example.com', role: 'user' }, canonical: null, nowMs: CUTOFF - 1000 });
  expect(r.state).toBe('enrolled');
  expect(r.enrolled).toBe(true);
  expect(r.plan).toBe('free');
  expect(r.entitlements).toContain('1 LBC AI Agent');
  expect(r.entitlements).toContain('1 Autopilot Task');
});

test('an existing Free account is enrolled and keeps exactly its Free plan', () => {
  const canonical = { plan: 'free', subscription_status: 'free' };
  const before = JSON.parse(JSON.stringify(canonical));
  const r = resolveEnrollment({ user: { email: 'old@example.com', role: 'user' }, canonical, nowMs: CUTOFF - 1000 });
  expect(r.state).toBe('enrolled');
  expect(r.plan).toBe('free');
  expect(canonical).toEqual(before); // nothing written or mutated
});

test('a paying user is reported as paid and never altered', () => {
  const canonical = { plan: 'ultra', subscription_status: 'active', subscription_expires_at: '2027-06-01T00:00:00.000Z' };
  const before = JSON.parse(JSON.stringify(canonical));
  const r = resolveEnrollment({ user: { email: 'paying@example.com', role: 'user' }, canonical, nowMs: CUTOFF - 1000 });
  expect(r.state).toBe('paid');
  expect(r.enrolled).toBe(false);
  expect(r.plan).toBe('ultra');
  expect(canonical).toEqual(before);
});

test('an expired or inactive paid record falls back to Free enrollment, not to a paid plan', () => {
  const expired = resolveEnrollment({
    user: { email: 'lapsed@example.com', role: 'user' },
    canonical: { plan: 'superagent', subscription_status: 'active', subscription_expires_at: '2026-06-01T00:00:00.000Z' },
    nowMs: CUTOFF - 1000,
  });
  expect(expired.state).toBe('enrolled');
  expect(expired.plan).toBe('free');

  const inactive = resolveEnrollment({
    user: { email: 'inactive@example.com', role: 'user' },
    canonical: { plan: 'superagent', subscription_status: 'inactive' },
    nowMs: CUTOFF - 1000,
  });
  expect(expired.plan).toBe('free');
  expect(inactive.state).toBe('enrolled');
  expect(planAtLeast(inactive.plan, 'superagent')).toBe(false);
});

test('at the cutoff enrollment closes and the account sits at baseline Free', () => {
  const canonical = { plan: 'free', subscription_status: 'free' };
  const r = resolveEnrollment({ user: { email: 'old@example.com', role: 'user' }, canonical, nowMs: CUTOFF });
  expect(r.open).toBe(false);
  expect(r.ended).toBe(true);
  expect(r.state).toBe('closed');
  expect(r.enrolled).toBe(false);
  expect(r.plan).toBe('free'); // baseline Free access is not removed
});

test('enrollment never grants anything above Free at any moment', () => {
  for (const nowMs of [CUTOFF - 86400000, CUTOFF - 1000, CUTOFF, CUTOFF + 86400000]) {
    const r = resolveEnrollment({ user: { email: 'u@example.com', role: 'user' }, canonical: null, nowMs });
    expect(planAtLeast(r.plan, 'superagent')).toBe(false);
    expect(r.entitlements?.some((t) => /agent/i.test(t) && !/^1 /.test(t)) || false).toBe(false);
  }
});

test('staff sessions are never enrolled: admin and owner stay as they are', () => {
  const admin = resolveEnrollment({ user: { email: 'staff@example.com', role: 'admin' }, canonical: null, nowMs: CUTOFF - 1000 });
  expect(admin.state).toBe('staff');
  expect(admin.enrolled).toBe(false);
  const founder = resolveEnrollment({ user: { email: 'mokhtartareksamara@gmail.com', role: 'user' }, canonical: null, nowMs: CUTOFF - 1000 });
  expect(founder.state).toBe('staff');
  expect(founder.plan).toBe('ultra'); // existing owner preview, unchanged by the overlay
});

test('at and after the cutoff the overlay reverts to baseline: closed, no deletion, Free access unchanged', () => {
  const canonical = { plan: 'free', subscription_status: 'free' };
  const atCutoff = resolveEnrollment({ user: { email: 'old@example.com', role: 'user' }, canonical, nowMs: CUTOFF });
  const after = resolveEnrollment({ user: { email: 'old@example.com', role: 'user' }, canonical, nowMs: CUTOFF + 5000 });
  for (const r of [atCutoff, after]) {
    expect(r.open).toBe(false);
    expect(r.ended).toBe(true);
    expect(r.state).toBe('closed');
    expect(r.enrolled).toBe(false);
    expect(r.plan).toBe('free'); // baseline account is untouched
    expect(r.entitlements).toBeUndefined();
  }
});

test('the public status exposes the window and asks for no invitation, payment or card', () => {
  const open = publicEnrollmentStatus(CUTOFF - 1000);
  expect(open.open).toBe(true);
  expect(open.ended).toBe(false);
  expect(open.requires_invitation).toBe(false);
  expect(open.requires_payment).toBe(false);
  expect(open.closes_at).toBe('2027-01-01T05:00:00.000Z');
  expect(open.free_entitlements).toContain('1 LBC AI Agent');

  const closed = publicEnrollmentStatus(CUTOFF);
  expect(closed.open).toBe(false);
  expect(publicEnrollmentStatus(CUTOFF + 1).ended).toBe(true);
});

test('enrolled Free is strictly below the paid plans', () => {
  const r = resolveEnrollment({ user: { email: 'a@example.com', role: 'user' }, canonical: null, nowMs: CUTOFF - 1000 });
  expect(planAtLeast(r.plan, 'superagent')).toBe(false);
  expect(planAtLeast(r.plan, 'ultra')).toBe(false);
  expect(planAtLeast(r.plan, 'free')).toBe(true);
});

test('the same account flips from enrolled to closed with no data work in between', () => {
  const user = { email: 'same@example.com', role: 'user' };
  const canonical = { plan: 'free', subscription_status: 'free' };
  expect(resolveEnrollment({ user, canonical, nowMs: CUTOFF - 1 }).state).toBe('enrolled');
  expect(resolveEnrollment({ user, canonical, nowMs: CUTOFF }).state).toBe('closed');
  expect(canonical).toEqual({ plan: 'free', subscription_status: 'free' });
});