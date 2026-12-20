import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCampus, grant, offer, quota, request, reserve, resources, total, renewalLines, validateCapacity } from '../src/services/campus.js'
import { attach, confirmSeats, detach, registerEditor } from '../src/services/campusStore.js'
import { campaignRate } from '../src/services/productPrice.service.js'

const now = Date.now(), end = now + 90 * 86400000
test('Presenter seats, team limits and registered editors stay independent', () => {
  const c = emptyCampus(1)
  confirmSeats(c, 'a', 3, end, now)
  confirmSeats(c, 'b', 17, end, now)
  assert.throws(() => confirmSeats(structuredClone(c), 'a', 1, end, now))
  for (const id of ['one', 'two']) registerEditor(c, 'a', 'Desk', id, '', '', now)
  assert.equal(quota(c,'a',now).base,7.5)
  assert.equal(quota(c,'a',now).remaining,null)
  assert.equal(resources(c,'cloud',now).free,2)
  attach(c,'a',c.rights[0].id,'pc',['pc'],now)
  assert.throws(() => attach(c,'a',c.rights[1].id,'pc',['pc'],now))
  detach(c,'a','pc')
  assert.equal(quota(c,'a',now).limit,7.5)
  assert.equal(quota(c,'a',end).limit,0)
})
test('paid Cloud seats require actual delivery, a third seat needs supplier capacity', () => {
  const c = emptyCampus(2)
  const o = request(c,'a',12,[offer('cloud',2)],end,now)
  assert.equal(total(o.lines),4500)
  assert.throws(() => grant(c,o,now))
  const third = request(c,'a',12,[offer('cloud',1)],end,now)
  assert.equal(third.status,'waiting')
  assert.throws(() => reserve(c,third,now))
  c.extra = 1
  reserve(c,third,now)
  for (const order of [o,third]) {
    order.status='paid'
    order.payment=order.id
    grant(c,order,now)
    grant(c,order,now)
  }
  assert.deepEqual(c.rights.map(r => r.source),['Campus','Campus','Дополнительное'])
  assert.throws(() => registerEditor(c,'b','X','pc','space',c.rights[0].id,now))
  registerEditor(c,'a','X','pc','space',c.rights[0].id,now)
  assert.throws(() => registerEditor(c,'a','Y','other','space',c.rights[0].id,now))
  detach(c,'a',c.editors[0].id)
  assert.equal(c.rights.length,3)
  assert.equal(c.rights[0].device,undefined)
})
test('storage packages, usage and optional renewal, including an explicit personal zero', () => {
  const c = emptyCampus(3)
  confirmSeats(c,'a',2,end,now)
  assert.throws(() => offer('storage',1))
  const o = request(c,'a',12,[offer('storage',10),offer('cloud',1)],end,now)
  assert.equal(o.status,'waiting')
  c.capacity = 200
  reserve(c,o,now)
  assert.equal(resources(c,'storage',now).free,140)
  assert.equal(resources(c,'storage',now+86400001).free,150)
  assert.throws(() => validateCapacity({...c, capacity: 50},now))
  o.payment=o.id
  o.status='paid'
  grant(c,o,now)
  c.usage.a = { gb: 15.5, at: now, by: 1 }
  assert.equal(quota(c,'a',now).remaining,-0.5)
  const ids = c.rights.slice(2).map(r=>r.id)
  assert.deepEqual([ids,ids.slice(0,1),ids.slice(1),[]].map(sel=>9000+total(renewalLines(c,'a',sel,end))),[12250,10000,11250,9000])
  assert.equal(campaignRate({priceUsd:45,priceRub:4500,personalCents:new Map([['a',0]])},'a').priceUsd,0)
  const renewal = request(c,'a',12,renewalLines(c,'a',ids,end),end+86400000,now,end)
  assert.equal(renewal.status,'reserved')
  assert.throws(()=>renewalLines(c,'a',ids,end))
  assert.equal(quota(c,'a',now).limit,15)
})
test('Bible licenses remain with the team after expiry and device release', () => {
  const c = emptyCampus(4)
  assert.throws(()=>offer('bible',1,'Синодальный перевод'))
  const o = request(c,'a',12,[offer('bible',2,'Перевод')],0,now)
  assert.throws(()=>reserve(c,o,now))
  o.lines[0].cents=1750
  reserve(c,o,now)
  o.payment=o.id
  o.status='paid'
  grant(c,o,now)
  grant(c,o,now)
  assert.equal(c.rights.length,2)
  const id = c.rights[0].id
  assert.throws(()=>attach(c,'b',id,'foreign',['foreign'],end))
  assert.throws(()=>attach(c,'a',id,'foreign',['own'],end))
  attach(c,'a',id,'own',['own'],end)
  detach(c,'a','own')
  assert.equal(c.rights[0].device,undefined)
  assert.equal(c.rights[0].team,'a')
  assert.equal(c.rights[0].end,0)
})

test('package prices are independent of GB count, old bills and later price changes', async t => {
  const { ProductPriceModel } = await import('../src/models/ProductPrice.js')
  const { refreshProductPrices } = await import('../src/services/productPrice.service.js')
  const records = [{ productId: 'campus.storage15', priceRub: 1249 }, { productId: 'campus.storage', priceRub: 120 }]
  t.mock.method(ProductPriceModel as any, 'find', () => ({ lean: async () => records }))
  await refreshProductPrices()
  const c = emptyCampus(2)
  c.capacity = 200
  const order = request(c, 'a', 1, [offer('storage', 15), offer('storage', 5)], end, now)
  assert.equal(total(order.lines), 1249 + 600)
  assert.equal(total([{product:'storage', title:'Хранилище, ГБ', units:10, cents:120}]), 1200)
  order.payment = 'test'
  order.status = 'paid'
  grant(c, order, now)
  assert.equal(quota(c, 'a', now).extra, 20)
  records[0].priceRub = 999
  await refreshProductPrices()
  assert.equal(total(order.lines), 1849)
  assert.equal(total(renewalLines(c, 'a', c.rights.map(r => r.id), end)), 999 + 600)
  records.length = 0
  await refreshProductPrices()
})
