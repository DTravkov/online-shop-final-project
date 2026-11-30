// Подробные тексты уведомлений: что видит покупатель и продавец, экранирование HTML и запасные тексты.
// Запуск (из папки telegram-bot/):  npm test

import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Job, OrderDetails } from '../src/api.js'
import { escape, notificationText } from '../src/notifications.js'
import { startBot } from './helpers/run-bot.js'

// Intl ставит неразрывные пробелы в суммах; в проверках сравниваем с обычными.
const plain = (text: string) => text.replace(/[  ]/g, ' ')

const customerOrder: OrderDetails = {
  audience: 'customer',
  order_date: '2026-11-30T10:54:00Z', // 15:54 по Алматы
  order_status: 'partially_shipped',
  payment_status: 'paid',
  delivery_address: 'Астана, Кабанбай батыра 7',
  total_amount: '103999.98',
  items: [
    { product_name: 'Phone', store_name: 'Alpha', quantity: 1, unit_price: '100000.00', subtotal: '100000.00' },
    { product_name: 'Cable <USB-C> & charger', store_name: 'Beta & Co', quantity: 2, unit_price: '1999.99', subtotal: '3999.98' },
  ],
  sellers: [{ store_name: 'Alpha', status: 'shipped' }, { store_name: 'Beta & Co', status: 'new' }],
  customer_name: null,
  seller_status: null,
}

const sellerOrder: OrderDetails = {
  audience: 'seller',
  order_date: '2026-11-30T10:54:00Z',
  order_status: 'new',
  payment_status: 'pending',
  delivery_address: 'Алматы, Абая 1',
  total_amount: '3999.98',
  items: [customerOrder.items[1]],
  sellers: [],
  customer_name: 'Айгерим <Сапарова>',
  seller_status: 'new',
}

const job = (event: string, extra: Partial<Job> = {}): Job =>
  ({ notification_id: 1, lease_id: 'lease', chat_id: '10', order_id: 42, event, ...extra })

test('NT-01 customer status message lists items, sellers, total and address', () => {
  const text = plain(notificationText(job('partially_shipped', { order: customerOrder })))
  assert.equal(text, [
    '📦 <b>Заказ №42 частично отправлен</b>',
    'Mint Market · заказ от 30.11.2026, 15:54',
    '',
    '<b>Статус по магазинам</b>',
    '• Alpha — отправлен',
    '• Beta &amp; Co — готовится к отправке',
    '',
    '<b>Состав заказа</b>',
    '• Phone × 1 — 100 000,00 ₸ · Alpha',
    '• Cable &lt;USB-C&gt; &amp; charger × 2 — 3 999,98 ₸ · Beta &amp; Co',
    '<b>Сумма:</b> 103 999,98 ₸ · <b>оплата:</b> оплачен',
    '<b>Адрес доставки:</b> Астана, Кабанбай батыра 7',
  ].join('\n'))
})

test('NT-02 seller sees own items, buyer and address, and a next step', () => {
  const text = plain(notificationText(job('seller_new_order', { order: sellerOrder })))
  assert.equal(text, [
    '🛒 <b>Новый заказ №42</b>',
    'Mint Market · заказ от 30.11.2026, 15:54',
    '',
    '<b>Ваши товары</b>',
    '• Cable &lt;USB-C&gt; &amp; charger × 2 — 3 999,98 ₸',
    '<b>Сумма:</b> 3 999,98 ₸',
    '<b>Оплата:</b> ожидает оплаты',
    '',
    '<b>Покупатель:</b> Айгерим &lt;Сапарова&gt;',
    '<b>Адрес доставки:</b> Алматы, Абая 1',
    '',
    'Отметьте отправку в кабинете продавца Mint Market.',
  ].join('\n'))

  const late = plain(notificationText(job('seller_new_order', {
    order: { ...sellerOrder, order_status: 'cancelled', seller_status: 'cancelled' },
  })))
  assert.match(late, /уже отменил этот заказ/)
  assert.doesNotMatch(late, /Отметьте отправку/)
})

test('NT-03 payment, cancellation and delivery messages explain the money', () => {
  const paid = plain(notificationText(job('paid', { order: { ...customerOrder, order_status: 'new' } })))
  assert.match(paid, /^💳 <b>Заказ №42 оплачен<\/b>/)
  assert.match(paid, /<b>Списано с баланса:<\/b> 103 999,98 ₸/)
  assert.doesNotMatch(paid, /Статус по магазинам/) // к оплате прогресс доставки не относится

  const refunded = plain(notificationText(job('cancelled', {
    order: { ...customerOrder, order_status: 'cancelled', payment_status: 'refunded' },
  })))
  assert.match(refunded, /<b>Возврат на баланс:<\/b> 103 999,98 ₸/)
  assert.doesNotMatch(refunded, /Статус по магазинам|Адрес доставки/)
  const unpaid = notificationText(job('cancelled', {
    order: { ...customerOrder, order_status: 'cancelled', payment_status: 'pending' },
  }))
  assert.match(unpaid, /не был оплачен/)

  const delivered = notificationText(job('delivered', { order: { ...customerOrder, order_status: 'delivered' } }))
  assert.match(delivered, /Оцените магазин/)
  const deliveredUnpaid = notificationText(job('delivered', {
    order: { ...customerOrder, order_status: 'delivered', payment_status: 'pending' },
  }))
  assert.doesNotMatch(deliveredUnpaid, /Оцените магазин/) // отзыв доступен только после оплаты
})

test('NT-04 long orders and names are shortened to stay within Telegram limits', () => {
  const items = Array.from({ length: 25 }, (_, index) => ({
    product_name: 'Очень длинное название товара '.repeat(10) + index,
    store_name: 'Магазин с очень длинным названием '.repeat(5),
    quantity: 1, unit_price: '1.00', subtotal: '1.00',
  }))
  const text = notificationText(job('shipped', { order: { ...customerOrder, items, delivery_address: 'А'.repeat(255) } }))
  assert.equal(text.split('\n').filter((line) => line.startsWith('• Очень')).length, 10)
  assert.match(text, /…и ещё 15 поз\./)
  assert.ok([...text].length < 4096, `length ${[...text].length}`)
})

test('NT-05 link confirmation names the account; old backend gets the short texts', () => {
  const seller = notificationText(job('link_success', { order_id: -1, account: { role: 'seller', email: 's@x.kz', name: 'Mint & <Co>' } }))
  assert.match(seller, /Магазин «Mint &amp; &lt;Co&gt;» · s@x\.kz/)
  assert.match(seller, /новых заказах/)
  const buyer = notificationText(job('link_success', { order_id: -1, account: { role: 'customer', email: 'b@x.kz', name: 'Айгерим' } }))
  assert.match(buyer, /Покупатель Айгерим · b@x\.kz/)
  assert.match(buyer, /оплате, отправке, доставке и отмене/)

  // Без подробностей (старый backend или чат уже отвязан) остаются прежние короткие тексты.
  assert.equal(notificationText(job('shipped', { order: null })), 'Mint Market · Заказ №42 отправлен.')
  assert.equal(notificationText(job('seller_new_order')), 'Mint Market · Новый заказ №42.')
  assert.throws(() => notificationText(job('payment_success')), /400/)
})

test('NT-06 escape covers every character Telegram HTML treats specially', () => {
  assert.equal(escape('<b>Tom & "Jerry"</b>'), '&lt;b&gt;Tom &amp; "Jerry"&lt;/b&gt;')
  // Неизвестные статусы показываются как есть, но тоже экранируются.
  const text = notificationText(job('shipped', { order: { ...customerOrder, sellers: [
    { store_name: 'A', status: '<new_status>' }, { store_name: 'B', status: 'shipped' },
  ] } }))
  assert.match(text, /• A — &lt;new_status&gt;/)
})

test('NT-07 the running bot sends detailed notifications as HTML', async () => {
  const bot = startBot({ job: { ...job('seller_new_order', { order: sellerOrder }), notification_id: 7, chat_id: '4242' } })
  try {
    await bot.waitFor(() => bot.backend('/telegram/bot/jobs/7/result').length === 1, 'result report')
    const [sent] = bot.telegram('sendMessage')
    assert.equal(sent.body.parse_mode, 'HTML')
    assert.equal(sent.body.chat_id, '4242')
    assert.match(plain(sent.body.text), /Cable &lt;USB-C&gt; &amp; charger × 2 — 3 999,98 ₸/)
    assert.deepEqual(bot.backend('/telegram/bot/jobs/7/result')[0].body, { lease_id: 'lease', outcome: 'sent' })
  } finally {
    await bot.stop()
  }
})
