import { ApiError, type AccountDetails, type DeliveryResult, type Job, type OrderDetails } from './api.js'

// Notifications are sent with parse_mode HTML: every value from the backend goes through escape().
const MAX_ITEMS = 10
const MAX_NAME = 80

const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'KZT', currencyDisplay: 'narrowSymbol' })
const dateTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Almaty' })

const briefStatuses = new Map([
  ['partially_shipped', 'частично отправлен'],
  ['shipped', 'отправлен'],
  ['partially_delivered', 'частично доставлен'],
  ['delivered', 'доставлен'],
  ['cancelled', 'отменён'],
])

const headlines = new Map([
  ['seller_new_order', ['🛒', 'Новый заказ №{id}']],
  ['paid', ['💳', 'Заказ №{id} оплачен']],
  ['cancelled', ['❌', 'Заказ №{id} отменён']],
  ['partially_shipped', ['📦', 'Заказ №{id} частично отправлен']],
  ['shipped', ['🚚', 'Заказ №{id} отправлен']],
  ['partially_delivered', ['📬', 'Заказ №{id} частично доставлен']],
  ['delivered', ['✅', 'Заказ №{id} доставлен']],
])

const sellerStatuses: Record<string, string> = {
  new: 'готовится к отправке',
  shipped: 'отправлен',
  delivered: 'доставлен',
  cancelled: 'отменён',
}

const paymentStatuses: Record<string, string> = {
  pending: 'ожидает оплаты',
  paid: 'оплачен',
  refunded: 'деньги возвращены',
}

export function escape(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function shorten(value: string, limit = MAX_NAME): string {
  const chars = [...value.trim()]
  return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : chars.join('')
}

function formatMoney(value: string): string {
  return money.format(Number(value))
}

function formatDate(value: string): string | null {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : dateTime.format(date)
}

function label(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value
}

function itemLines(order: OrderDetails, withStore: boolean): string[] {
  const lines = order.items.slice(0, MAX_ITEMS).map((item) => {
    const store = withStore ? ` · ${escape(shorten(item.store_name, 40))}` : ''
    return `• ${escape(shorten(item.product_name))} × ${item.quantity} — ${formatMoney(item.subtotal)}${store}`
  })
  const hidden = order.items.length - MAX_ITEMS
  if (hidden > 0) lines.push(`…и ещё ${hidden} поз. — смотрите заказ на сайте`)
  return lines
}

function sellerMessage(order: OrderDetails): string[] {
  const lines = ['', '<b>Ваши товары</b>', ...itemLines(order, false)]
  lines.push(`<b>Сумма:</b> ${formatMoney(order.total_amount)}`)
  lines.push(`<b>Оплата:</b> ${escape(label(paymentStatuses, order.payment_status))}`)
  lines.push('')
  if (order.customer_name) lines.push(`<b>Покупатель:</b> ${escape(order.customer_name)}`)
  if (order.delivery_address) lines.push(`<b>Адрес доставки:</b> ${escape(order.delivery_address)}`)
  if (order.order_status === 'cancelled') {
    lines.push('', '⚠️ Покупатель уже отменил этот заказ — отправлять его не нужно.')
  } else if (order.seller_status === 'new') {
    lines.push('', 'Отметьте отправку в кабинете продавца Mint Market.')
  }
  return lines
}

function customerMessage(event: string, order: OrderDetails): string[] {
  const total = formatMoney(order.total_amount)
  const lines: string[] = []
  if (event === 'paid') lines.push('', `<b>Списано с баланса:</b> ${total}`)
  if (event === 'cancelled') {
    lines.push('', order.payment_status === 'refunded'
      ? `<b>Возврат на баланс:</b> ${total}`
      : 'Заказ не был оплачен, деньги не списывались.')
  }

  // Delivery progress belongs in status messages; with one shop it repeats the headline.
  const sellers = order.sellers ?? []
  if (sellers.length > 1 && event !== 'cancelled' && event !== 'paid') {
    lines.push('', '<b>Статус по магазинам</b>')
    for (const seller of sellers.slice(0, MAX_ITEMS)) {
      lines.push(`• ${escape(shorten(seller.store_name, 40))} — ${escape(label(sellerStatuses, seller.status))}`)
    }
  }

  lines.push('', '<b>Состав заказа</b>', ...itemLines(order, true))
  if (event !== 'paid' && event !== 'cancelled') {
    lines.push(`<b>Сумма:</b> ${total} · <b>оплата:</b> ${escape(label(paymentStatuses, order.payment_status))}`)
  }
  if (order.delivery_address && event !== 'cancelled') {
    lines.push(`<b>Адрес доставки:</b> ${escape(order.delivery_address)}`)
  }
  if (event === 'delivered' && order.payment_status === 'paid') {
    lines.push('', 'Оцените магазин в разделе «Мои заказы» на сайте Mint Market — это поможет другим покупателям.')
  }
  return lines
}

function orderMessage(job: Job, order: OrderDetails): string {
  const [icon, title] = headlines.get(job.event)!
  const date = formatDate(order.order_date)
  const lines = [
    `${icon} <b>${title.replace('{id}', String(job.order_id))}</b>`,
    date ? `Mint Market · заказ от ${date}` : 'Mint Market',
    ...(order.audience === 'seller' ? sellerMessage(order) : customerMessage(job.event, order)),
  ]
  return lines.join('\n')
}

function linkMessage(account: AccountDetails): string {
  const email = escape(account.email)
  if (account.role === 'seller') {
    return [
      '✅ <b>Telegram подключён к Mint Market</b>',
      `Магазин «${escape(account.name)}» · ${email}`,
      '',
      'Сюда будут приходить уведомления о новых заказах с товарами вашего магазина: состав, сумма, покупатель и адрес доставки.',
      'Отключить уведомления можно в профиле на сайте.',
    ].join('\n')
  }
  return [
    '✅ <b>Telegram подключён к Mint Market</b>',
    `Покупатель ${escape(account.name)} · ${email}`,
    '',
    'Сюда будут приходить уведомления об оплате, отправке, доставке и отмене ваших заказов.',
    'Отключить уведомления можно в профиле на сайте.',
  ].join('\n')
}

// Short texts for jobs without details (older backend, or the chat was unlinked since).
function briefText(job: Job): string {
  if (job.event === 'seller_new_order') return `Mint Market · Новый заказ №${job.order_id}.`
  if (job.event === 'link_success') return 'Mint Market · Ваш аккаунт успешно привязан! Уведомления о заказах будут приходить в этот чат.'
  if (job.event === 'unlink_success') return 'Mint Market · Ваш аккаунт был отвязан. Уведомления о заказах более не будут приходить в этот чат.'
  if (job.event === 'paid') return `Mint Market · Заказ №${job.order_id} оплачен.`
  const status = briefStatuses.get(job.event)
  if (!status) throw new ApiError(400)
  return `Mint Market · Заказ №${job.order_id} ${status}.`
}

// Returns HTML for parse_mode=HTML. Throws ApiError(400) for an unknown event.
export function notificationText(job: Job): string {
  if (job.event === 'link_success' && job.account) return linkMessage(job.account)
  if (job.order && headlines.has(job.event)) return orderMessage(job, job.order)
  return briefText(job)
}

export function deliveryFailure(error: unknown): DeliveryResult {
  if (error instanceof ApiError) {
    if (error.status === 429) return { outcome: 'retry', retry_after: Math.min(error.retryAfter, 86400) }
    if (error.status >= 400 && error.status < 500 && error.status !== 408) return { outcome: 'failed' }
  }
  return { outcome: 'retry' }
}
