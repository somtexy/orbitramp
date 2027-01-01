import test from 'node:test';import assert from 'node:assert/strict';import {feeFor,quote,transition,verifyFlutterwaveWebhook,IdempotencyStore,isStellarAddress,assertWithinLimits} from '../server/core.js';
test('fees tiers',()=>{assert.equal(feeFor(10000),200);assert.equal(feeFor(100000),1000);assert.equal(feeFor(1000000),7000)});
test('quote 100k example',()=>{const q=quote({amount:100000,baseRate:1500,spreadBps:167});assert.equal(q.fee,1000);assert.ok(q.receive>64&&q.receive<65.5)});
test('stellar only',()=>assert.throws(()=>quote({amount:100000,asset:'BTC'})));
test('state machine blocks claim before payment',()=>{const o={status:'created'};assert.throws(()=>transition(o,'sent'));transition(o,'payment_pending');transition(o,'payment_confirmed');transition(o,'wallet_submitted');transition(o,'trustline_required');transition(o,'ready_to_send');transition(o,'sending');transition(o,'sent');assert.equal(o.status,'sent')});
test('webhook signature timing safe',()=>{assert.equal(verifyFlutterwaveWebhook({secretHash:'abc',header:'abc'}),true);assert.equal(verifyFlutterwaveWebhook({secretHash:'abc',header:'abd'}),false)});
test('idempotency runs once',async()=>{let n=0;const s=new IdempotencyStore();await Promise.all([s.run('k',async()=>++n),s.run('k',async()=>++n)]);assert.equal(n,1)});
test('wallet validation and limits',()=>{assert.equal(isStellarAddress('G'+'A'.repeat(55)),true);assert.equal(isStellarAddress('bad'),false);assert.throws(()=>assertWithinLimits({amount:2000000}));assert.throws(()=>assertWithinLimits({amount:10000,paused:true}))});
