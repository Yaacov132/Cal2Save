/**
 * Comprehensive Automated Test Suite for Cal2Save Subscriptions & Payments
 */

const assert = require('assert');
const subscriptionService = require('./subscriptionService');
const tranzilaGateway = require('./tranzilaGateway');

async function runTests() {
  console.log('====================================================');
  console.log('🧪 Starting Cal2Save Payments & Subscription Test Suite');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ ${name}`);
      console.error(`    Error: ${err.message}`);
      failed++;
    }
  }

  // ----------------------------------------------------
  // TEST 1: 45-Day Trial Calculation
  // ----------------------------------------------------
  await test('45-day trial ends exactly 45 days from creation', async () => {
    const start = new Date('2026-10-01T00:00:00.000Z');
    const endIso = subscriptionService.calculateTrialEnd(start);
    const end = new Date(endIso);
    const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    assert.strictEqual(diffDays, 45, 'Trial duration must be exactly 45 days');
  });

  // ----------------------------------------------------
  // TEST 2: Entitlement Logic
  // ----------------------------------------------------
  await test('Entitlement is valid for active trial within 45 days', async () => {
    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const sub = { status: 'trial', trialEndsAt: future };
    assert.strictEqual(subscriptionService.isEntitlementValid(sub), true);
  });

  await test('Entitlement is invalid for expired trial', async () => {
    const past = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const sub = { status: 'trial', trialEndsAt: past };
    assert.strictEqual(subscriptionService.isEntitlementValid(sub), false);
  });

  await test('Entitlement is retained when autoRenew=false until currentPeriodEnd', async () => {
    const future = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const sub = { status: 'active', autoRenew: false, currentPeriodEnd: future };
    assert.strictEqual(subscriptionService.isEntitlementValid(sub), true, 'User must retain access until paid cycle ends');
  });

  await test('Entitlement is retained during past_due 3-day grace period', async () => {
    const graceEnd = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const sub = { status: 'past_due', pastDueGraceEnd: graceEnd };
    assert.strictEqual(subscriptionService.isEntitlementValid(sub), true);
  });

  // ----------------------------------------------------
  // TEST 3: Tranzila Gateway Response & Sandbox Simulation
  // ----------------------------------------------------
  await test('Tranzila response verification detects Response 000 as approved', async () => {
    const payload = {
      Response: '000',
      TranzilaTK: 'TK-12345',
      tran_id: 'TRAN-999',
      sum: '19.90',
      myid: '4092',
      cardtype: 'Mastercard',
      u71: 'user-abc-123'
    };
    const res = tranzilaGateway.verifyTranzilaResponse(payload);
    assert.strictEqual(res.isApproved, true);
    assert.strictEqual(res.token, 'TK-12345');
    assert.strictEqual(res.uid, 'user-abc-123');
    assert.strictEqual(res.cardMask, '**** 4092');
  });

  await test('Tranzila response verification detects Response 004 as declined', async () => {
    const payload = {
      Response: '004',
      sum: '19.90',
      tran_id: 'TRAN-ERR'
    };
    const res = tranzilaGateway.verifyTranzilaResponse(payload);
    assert.strictEqual(res.isApproved, false);
    assert.strictEqual(res.responseCode, '004');
    assert.ok(res.failureReason.includes('סירוב'), 'Should provide Hebrew failure explanation');
  });

  await test('Sandbox simulation generates appropriate response codes', async () => {
    const successSim = tranzilaGateway.simulateSandboxPayment({ uid: 'u1', scenario: 'success' });
    assert.strictEqual(successSim.Response, '000');
    assert.ok(successSim.TranzilaTK.startsWith('TK-SIM-'));

    const declineSim = tranzilaGateway.simulateSandboxPayment({ uid: 'u1', scenario: 'decline' });
    assert.strictEqual(declineSim.Response, '004');

    const expSim = tranzilaGateway.simulateSandboxPayment({ uid: 'u1', scenario: 'expired' });
    assert.strictEqual(expSim.Response, '033');
  });

  // ----------------------------------------------------
  // TEST 4: Idempotent Ingestion & Duplicate Protection
  // ----------------------------------------------------
  await test('Mock DB transaction guarantees order idempotency and prevents double extension', async () => {
    const store = {
      subscription_orders: new Map(),
      subscriptions: new Map(),
      users: new Map()
    };

    const mockDb = {
      collection: (name) => {
        if (!store[name]) store[name] = new Map();
        return {
          doc: (id) => ({
            id,
            get: async () => ({
              exists: store[name]?.has(id),
              data: () => store[name]?.get(id)
            }),
            set: async (data, opts) => {
              if (opts?.merge && store[name]?.has(id)) {
                store[name].set(id, { ...store[name].get(id), ...data });
              } else {
                store[name].set(id, data);
              }
            },
            update: async (data) => {
              const current = store[name]?.get(id) || {};
              store[name].set(id, { ...current, ...data });
            }
          })
        };
      },
      runTransaction: async (updateFn) => {
        const fakeTx = {
          get: async (ref) => ref.get(),
          set: async (ref, data, opts) => ref.set(data, opts)
        };
        return await updateFn(fakeTx);
      }
    };

    // First arrival of order ORD-100
    const firstRes = await subscriptionService.applySuccessfulOrder(mockDb, {
      uid: 'user-test-1',
      orderId: 'ORD-100',
      tranId: 'TRAN-100',
      source: 'tranzila',
      amount: 19.90,
      currency: 'ILS',
      token: 'TK-100',
      cardMask: '**** 4092'
    });
    assert.strictEqual(firstRes.isDuplicate, false);
    assert.strictEqual(store.subscriptions.get('user-test-1').status, 'active');
    const firstPeriodEnd = store.subscriptions.get('user-test-1').currentPeriodEnd;

    // Second arrival of same order ORD-100 (delayed / duplicate webhook)
    const secondRes = await subscriptionService.applySuccessfulOrder(mockDb, {
      uid: 'user-test-1',
      orderId: 'ORD-100',
      tranId: 'TRAN-100',
      source: 'tranzila',
      amount: 19.90
    });
    assert.strictEqual(secondRes.isDuplicate, true, 'Duplicate order must be flagged as duplicate');
    assert.strictEqual(store.subscriptions.get('user-test-1').currentPeriodEnd, firstPeriodEnd, 'Duplicate webhook must not double-extend expiration');
  });

  // ----------------------------------------------------
  // TEST 5: Auto-Renewal Cancellation
  // ----------------------------------------------------
  await test('Cancellation keeps subscription active until currentPeriodEnd for web source', async () => {
    const future = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
    const store = {
      subscriptions: new Map([
        ['user-test-web', {
          uid: 'user-test-web',
          source: 'tranzila',
          status: 'active',
          autoRenew: true,
          currentPeriodEnd: future
        }]
      ]),
      users: new Map()
    };

    const mockDb = {
      collection: (name) => {
        if (!store[name]) store[name] = new Map();
        return {
          doc: (id) => ({
            get: async () => ({
              exists: store[name]?.has(id),
              data: () => store[name]?.get(id)
            }),
            update: async (data) => {
              const current = store[name]?.get(id) || {};
              store[name].set(id, { ...current, ...data });
            },
            set: async () => {}
          })
        };
      }
    };

    const cancelRes = await subscriptionService.cancelAutoRenewal(mockDb, 'user-test-web');
    assert.strictEqual(cancelRes.success, true);
    assert.strictEqual(cancelRes.autoRenew, false);
    const updatedSub = store.subscriptions.get('user-test-web');
    assert.strictEqual(updatedSub.autoRenew, false);
    assert.strictEqual(updatedSub.status, 'active', 'Status must remain active until end of cycle');
  });

  // ----------------------------------------------------
  // TEST 6: Store Subscription Routing
  // ----------------------------------------------------
  await test('Cancellation of Apple IAP directs user to Apple ID settings', async () => {
    const store = {
      subscriptions: new Map([
        ['user-apple', {
          uid: 'user-apple',
          source: 'apple_iap',
          status: 'active',
          autoRenew: true
        }]
      ])
    };

    const mockDb = {
      collection: () => ({
        doc: (id) => ({
          get: async () => ({
            exists: store.subscriptions.has(id),
            data: () => store.subscriptions.get(id)
          })
        })
      })
    };

    const res = await subscriptionService.cancelAutoRenewal(mockDb, 'user-apple');
    assert.strictEqual(res.requiresStoreAction, true);
    assert.strictEqual(res.store, 'apple');
    assert.ok(res.managementUrl.includes('apple.com'));
  });

  console.log(`\n====================================================`);
  console.log(`📊 Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`====================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
