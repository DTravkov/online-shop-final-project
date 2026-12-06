
// AdminPage.jsx

import { useEffect, useState } from 'react'

import {
  apiGet,
  apiPatch,
  formatDate,
  formatPrice,
  getErrorMessage
} from '../api.js'

import { t } from '../i18n.js'

import {
  Button,
  PageLoading,
  Status
} from '../components/Common.jsx'

import { getStatusName } from '../helpers.js'


// Количество заказов на одной странице.
const PAGE_SIZE = 50


// Главная страница администратора.
export default function AdminPage({ token, showToast }) {

  // Общая статистика платформы.
  const [summary, setSummary] = useState(null)

  // Самые продаваемые товары.
  const [topProducts, setTopProducts] = useState([])

  // Заказы на текущей странице.
  const [orders, setOrders] = useState([])

  // Фильтры заказов.
  const [orderStatus, setOrderStatus] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')

  // Пагинация заказов.
  const [orderOffset, setOrderOffset] = useState(0)

  // Состояния загрузки.
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)

  // Ошибки.
  const [summaryError, setSummaryError] = useState('')
  const [ordersError, setOrdersError] = useState('')
  const [detailError, setDetailError] = useState('')

  // Выбранный заказ.
  const [selectedOrder, setSelectedOrder] = useState(null)

  // ID заказа, который сейчас обрабатывается.
  const [busyOrder, setBusyOrder] = useState(null)


  // Получить статистику платформы.
  async function loadSummary() {

    setSummaryLoading(true)
    setSummaryError('')

    try {

      const result = await apiGet(
        '/admin/analytics/summary',
        token
      )

      setSummary(result)

    } catch (error) {

      setSummaryError(getErrorMessage(error))

    } finally {

      setSummaryLoading(false)

    }

  }


  // Получить пять популярных товаров.
  async function loadTopProducts() {

    try {

      const result = await apiGet(
        '/admin/analytics/top-products?limit=5',
        token
      )

      if (Array.isArray(result)) {
        setTopProducts(result)
      } else {
        setTopProducts([])
      }

    } catch (error) {

      setSummaryError(getErrorMessage(error))

    }

  }


  // Получить заказы с фильтрами и пагинацией.
  async function loadOrders() {

    setOrdersLoading(true)
    setOrdersError('')

    const params = new URLSearchParams()

    params.set('offset', String(orderOffset))
    params.set('limit', String(PAGE_SIZE))

    if (orderStatus !== '') {
      params.set('order_status', orderStatus)
    }

    if (paymentStatus !== '') {
      params.set('payment_status', paymentStatus)
    }

    try {

      const result = await apiGet(
        '/admin/orders?' + params.toString(),
        token
      )

      if (Array.isArray(result)) {
        setOrders(result)
      } else {
        setOrders([])
      }

    } catch (error) {

      setOrdersError(getErrorMessage(error))
      setOrders([])

    } finally {

      setOrdersLoading(false)

    }

  }


  // Загружаем статистику при открытии панели.
  useEffect(() => {

    loadSummary()
    loadTopProducts()

  }, [token])


  // Загружаем заказы при изменении фильтров или страницы.
  useEffect(() => {

    loadOrders()

  }, [token, orderStatus, paymentStatus, orderOffset])


  // Открыть подробности заказа.
  async function openOrder(orderId) {

    setDetailLoading(true)
    setDetailError('')
    setSelectedOrder(null)

    try {

      const result = await apiGet(
        '/admin/orders/' + orderId,
        token
      )

      setSelectedOrder(result)

    } catch (error) {

      setDetailError(getErrorMessage(error))

    } finally {

      setDetailLoading(false)

    }

  }


  // Изменить статус оплаты.
  async function updatePayment(order) {

    let nextStatus = ''
    let confirmMessage = ''

    // Неотменённый заказ с ожидающей оплатой можно оплатить.
    if (order.payment_status === 'pending') {

      if (order.order_status === 'cancelled') {

        showToast(t('Нельзя оплатить отменённый заказ'))
        return

      }

      nextStatus = 'paid'
      confirmMessage = t('Подтвердить оплату заказа?')

    }

    // Оплаченный заказ можно вернуть.
    if (order.payment_status === 'paid') {

      nextStatus = 'refunded'
      confirmMessage = t('Подтвердить возврат средств?')

    }

    // Если переход не предусмотрен, прекращаем работу.
    if (nextStatus === '') {
      return
    }

    // Просим подтвердить финансовую операцию.
    if (!window.confirm(confirmMessage)) {
      return
    }

    const orderId = order.order_id

    let shouldRefreshDetails = false

    if (selectedOrder) {
      if (selectedOrder.order_id === orderId) {
        shouldRefreshDetails = true
      }
    }

    setBusyOrder(orderId)
    setOrdersError('')

    try {

      await apiPatch(
        '/admin/orders/' + orderId + '/payment-status',
        {
          payment_status: nextStatus
        },
        token
      )

      showToast(t('Статус оплаты обновлён'))

      // Обновляем информацию после успешной операции.
      await loadOrders()
      await loadSummary()

      // Если окно подробностей было открыто, обновляем его.
      if (shouldRefreshDetails) {
        await openOrder(orderId)
      }

    } catch (error) {

      setOrdersError(getErrorMessage(error))

    } finally {

      setBusyOrder(null)

    }

  }


  // Обновить всю панель.
  async function refreshDashboard() {

    await loadSummary()
    await loadTopProducts()
    await loadOrders()

  }


  // Пока статистика загружается, показываем экран загрузки.
  if (summaryLoading && summary === null) {

    return (
      <PageLoading
        label={t('Загружаем панель администратора…')}
      />
    )

  }


  // Определяем номера первого и последнего заказа.
  let firstOrderNumber = 0

  if (orders.length > 0) {
    firstOrderNumber = orderOffset + 1
  }

  const lastOrderNumber = orderOffset + orders.length


  return (

    <section className="admin-page">


      {/* Заголовок панели. */}

      <div className="admin-hero">

        <div>

          <p className="admin-eyebrow">
            {t('АДМИНИСТРИРОВАНИЕ ПЛАТФОРМЫ')}
          </p>

          <h1>
            {t('Панель администратора')}
          </h1>

          <p>
            {t('Управление платформой, аналитика и контроль заказов.')}
          </p>

        </div>

        <Button
          onClick={refreshDashboard}
          disabled={summaryLoading || ordersLoading}
        >
          {t('Обновить данные')}
        </Button>

      </div>


      {/* Ошибки загрузки статистики. */}

      {summaryError ? (

        <div className="inline-error">
          {summaryError}
        </div>

      ) : null}


      {/* Статистика пользователей. */}

      {summary ? (

        <>

          <h2 className="admin-section-title">
            {t('Пользователи')}
          </h2>


          <div className="admin-stats-grid">


            <div className="admin-stat-card">

              <span>
                {t('Всего аккаунтов')}
              </span>

              <strong>
                {summary.users.accounts}
              </strong>

              <small>
                {t('Все зарегистрированные аккаунты')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>
                {t('Аккаунты покупателей')}
              </span>

              <strong>
                {summary.users.customers}
              </strong>

              <small>
                {t('Аккаунты покупателей')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>
                {t('Зарегистрированные магазины')}
              </span>

              <strong>
                {summary.users.sellers}
              </strong>

              <small>
                {t('Зарегистрированные магазины')}
              </small>

            </div>

          </div>


          {/* Статистика товаров и заказов. */}

          <h2 className="admin-section-title">
            {t('Показатели платформы')}
          </h2>


          <div className="admin-stats-grid">


            <div className="admin-stat-card">

              <span>{t('Всего товаров')}</span>

              <strong>
                {summary.products.total}
              </strong>

              <small>
                {t('Все товары платформы')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>{t('Активные товары')}</span>

              <strong>
                {summary.products.active}
              </strong>

              <small>
                {t('Доступны покупателям')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>{t('Нет в наличии')}</span>

              <strong>
                {summary.products.out_of_stock}
              </strong>

              <small>
                {t('Товары с нулевым остатком')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>{t('Всего заказов')}</span>

              <strong>
                {summary.orders.total}
              </strong>

              <small>
                {t('Все заказы покупателей')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>{t('Продано единиц')}</span>

              <strong>
                {summary.orders.items_sold}
              </strong>

              <small>
                {t('Количество проданных товаров')}
              </small>

            </div>


            <div className="admin-stat-card admin-stat-highlight">

              <span>{t('Оплаченная выручка')}</span>

              <strong>
                {formatPrice(summary.orders.paid_revenue)}
              </strong>

              <small>
                {t('Только оплаченные заказы')}
              </small>

            </div>


            <div className="admin-stat-card">

              <span>{t('Средний оплаченный заказ')}</span>

              <strong>
                {formatPrice(summary.orders.average_paid_order)}
              </strong>

              <small>
                {t('Средняя сумма оплаты')}
              </small>

            </div>

          </div>


          {/* Количество заказов по статусам. */}

          <div className="admin-two-columns">


            <div className="admin-panel">

              <h2>{t('Статусы заказов')}</h2>

              {Object.entries(
                summary.orders.by_order_status || {}
              ).map(([status, count]) => (

                <div className="admin-status-row" key={status}>

                  <span>
                    {getStatusName(status)}
                  </span>

                  <strong>{count}</strong>

                </div>

              ))}

            </div>


            <div className="admin-panel">

              <h2>{t('Статусы оплаты')}</h2>

              {Object.entries(
                summary.orders.by_payment_status || {}
              ).map(([status, count]) => (

                <div className="admin-status-row" key={status}>

                  <span>
                    {getStatusName(status)}
                  </span>

                  <strong>{count}</strong>

                </div>

              ))}

            </div>

          </div>


          {/* Популярные товары. */}

          <div className="admin-panel admin-top-products">

            <div className="admin-panel-heading">

              <div>

                <p className="admin-eyebrow">
                  {t('АНАЛИТИКА')}
                </p>

                <h2>
                  {t('Популярные товары')}
                </h2>

              </div>

              <span>{t('ТОП 5')}</span>

            </div>


            {topProducts.length === 0 ? (

              <p className="admin-muted">
                {t('Пока нет данных')}
              </p>

            ) : (

              <div className="admin-table-wrap">

                <table className="admin-table">

                  <thead>

                    <tr>
                      <th>{t('Товар')}</th>
                      <th>{t('Магазин')}</th>
                      <th>{t('Продано')}</th>
                      <th>{t('Выручка')}</th>
                    </tr>

                  </thead>


                  <tbody>

                    {topProducts.map((product) => (

                      <tr key={product.product_id}>

                        <td>

                          <strong>
                            {product.product_name}
                          </strong>

                          <small>
                            ID: {product.product_id}
                          </small>

                        </td>

                        <td>{product.store_name}</td>

                        <td>{product.units_sold}</td>

                        <td>
                          <strong>
                            {formatPrice(product.revenue)}
                          </strong>
                        </td>

                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>

            )}

          </div>

        </>

      ) : null}


      {/* Управление заказами. */}

      <div className="admin-orders-section">


        <div className="admin-panel-heading">

          <div>

            <p className="admin-eyebrow">
              {t('УПРАВЛЕНИЕ')}
            </p>

            <h2>
              {t('Все заказы')}
            </h2>

          </div>

          <span className="admin-order-count">
            {orders.length}
          </span>

        </div>


        {/* Фильтры заказов. */}

        <div className="admin-filters">


          <label>

            <span>{t('Статус заказа')}</span>

            <select
              value={orderStatus}
              onChange={(event) => {
                setOrderStatus(event.target.value)
                setOrderOffset(0)
              }}
            >

              <option value="">
                {t('Все статусы')}
              </option>

              <option value="new">
                {t('Новый')}
              </option>

              <option value="partially_shipped">
                {t('Частично отправлен')}
              </option>

              <option value="shipped">
                {t('В пути')}
              </option>

              <option value="partially_delivered">
                {t('Частично доставлен')}
              </option>

              <option value="delivered">
                {t('Доставлен')}
              </option>

              <option value="cancelled">
                {t('Отменён')}
              </option>

            </select>

          </label>


          <label>

            <span>{t('Статус оплаты')}</span>

            <select
              value={paymentStatus}
              onChange={(event) => {
                setPaymentStatus(event.target.value)
                setOrderOffset(0)
              }}
            >

              <option value="">
                {t('Все статусы')}
              </option>

              <option value="pending">
                {t('Ожидает оплаты')}
              </option>

              <option value="paid">
                {t('Оплачен')}
              </option>

              <option value="refunded">
                {t('Возвращён')}
              </option>

            </select>

          </label>

        </div>


        {ordersError ? (

          <div className="inline-error">
            {ordersError}
          </div>

        ) : null}


        {ordersLoading ? (

          <PageLoading
            label={t('Загружаем заказы…')}
          />

        ) : orders.length === 0 ? (

          <div className="admin-empty">
            {t('Заказы не найдены')}
          </div>

        ) : (

          <div className="admin-table-wrap">

            <table className="admin-table">

              <thead>

                <tr>
                  <th>{t('Заказ')}</th>
                  <th>{t('ID покупателя')}</th>
                  <th>{t('Дата')}</th>
                  <th>{t('Сумма заказа')}</th>
                  <th>{t('Статус заказа')}</th>
                  <th>{t('Статус оплаты')}</th>
                  <th>{t('Действия')}</th>
                </tr>

              </thead>


              <tbody>

                {orders.map((order) => {

                  let canPay = false
                  let canRefund = false

                  if (order.payment_status === 'pending') {

                    if (order.order_status !== 'cancelled') {
                      canPay = true
                    }

                  }

                  if (order.payment_status === 'paid') {
                    canRefund = true
                  }

                  return (

                    <tr key={order.order_id}>

                      <td>
                        <strong>
                          #{order.order_id}
                        </strong>
                      </td>

                      <td>
                        #{order.customer_id}
                      </td>

                      <td>
                        {formatDate(order.order_date)}
                      </td>

                      <td>
                        <strong>
                          {formatPrice(order.total_amount)}
                        </strong>
                      </td>

                      <td>
                        <Status value={order.order_status} />
                      </td>

                      <td>
                        <Status value={order.payment_status} />
                      </td>

                      <td>

                        <div className="admin-actions">

                          <button
                            className="admin-action-button"
                            onClick={() => openOrder(order.order_id)}
                          >
                            {t('Подробнее')}
                          </button>


                          {canPay ? (

                            <button
                              className="admin-action-button admin-action-accent"
                              disabled={busyOrder === order.order_id}
                              onClick={() => updatePayment(order)}
                            >
                              {busyOrder === order.order_id
                                ? t('Подождите…')
                                : t('Отметить оплаченным')}
                            </button>

                          ) : null}


                          {canRefund ? (

                            <button
                              className="admin-action-button admin-action-danger"
                              disabled={busyOrder === order.order_id}
                              onClick={() => updatePayment(order)}
                            >
                              {busyOrder === order.order_id
                                ? t('Подождите…')
                                : t('Оформить возврат')}
                            </button>

                          ) : null}

                        </div>

                      </td>

                    </tr>

                  )

                })}

              </tbody>

            </table>

          </div>

        )}


        {/* Переключение страниц заказов. */}

        <div
          className="admin-pagination"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '14px',
            marginTop: '22px',
          }}
        >

          <Button
            variant="outline"
            disabled={orderOffset === 0 || ordersLoading}
            onClick={() => {
              setOrderOffset(
                Math.max(0, orderOffset - PAGE_SIZE)
              )
            }}
          >
            {t('Назад')}
          </Button>


          <span
            style={{
              color: 'var(--admin-muted)',
              fontSize: '13px',
            }}
          >
            {firstOrderNumber}–{lastOrderNumber}
          </span>


          <Button
            variant="outline"
            disabled={orders.length < PAGE_SIZE || ordersLoading}
            onClick={() => {
              setOrderOffset(orderOffset + PAGE_SIZE)
            }}
          >
            {t('Далее')}
          </Button>

        </div>

      </div>


      {/* Индикатор загрузки подробностей заказа. */}

      {detailLoading ? (

        <div className="admin-detail-loading">

          <PageLoading
            label={t('Загружаем заказ…')}
          />

        </div>

      ) : null}


      {detailError ? (

        <div className="inline-error">
          {detailError}
        </div>

      ) : null}


      {/* Подробная информация о выбранном заказе. */}

      {selectedOrder ? (

        <div
          className="admin-modal-backdrop"
          onClick={() => setSelectedOrder(null)}
        >

          <div
            className="admin-detail-modal"
            onClick={(event) => event.stopPropagation()}
          >

            <div className="admin-panel-heading">

              <div>

                <p className="admin-eyebrow">
                  {t('ПОДРОБНОСТИ')}
                </p>

                <h2>
                  {t('Заказ')} #{selectedOrder.order_id}
                </h2>

              </div>

              <button
                className="admin-close-button"
                onClick={() => setSelectedOrder(null)}
                aria-label={t('Закрыть')}
              >
                ×
              </button>

            </div>


            {/* Статусы заказа и оплаты. */}

            <div className="admin-detail-statuses">

              <Status value={selectedOrder.order_status} />

              <Status value={selectedOrder.payment_status} />

            </div>


            {/* Основная информация. */}

            <div className="admin-detail-info">


              <p>
                <span>{t('ID покупателя')}</span>
                <strong>#{selectedOrder.customer_id}</strong>
              </p>


              <p>
                <span>{t('Дата')}</span>
                <strong>
                  {formatDate(selectedOrder.order_date)}
                </strong>
              </p>


              <p>
                <span>{t('Адрес доставки')}</span>
                <strong>
                  {selectedOrder.delivery_address || '—'}
                </strong>
              </p>


              <p>
                <span>{t('Сумма заказа')}</span>
                <strong>
                  {formatPrice(selectedOrder.total_amount)}
                </strong>
              </p>

            </div>


            {/* Состав заказа. */}

            <h3>{t('Состав заказа')}</h3>

            <div className="admin-detail-items">

              {(selectedOrder.items || []).map((item) => (

                <div
                  className="admin-detail-item"
                  key={item.order_item_id}
                >

                  <div>

                    <strong>{item.product_name}</strong>

                    <small>{item.store_name}</small>

                  </div>

                  <div>

                    <span>
                      {item.quantity} × {formatPrice(item.unit_price)}
                    </span>

                    <strong>
                      {formatPrice(item.subtotal)}
                    </strong>

                  </div>

                </div>

              ))}

            </div>


            {/* Информация о доставке продавцов. */}

            <h3>{t('Доставка продавцов')}</h3>

            <div className="admin-detail-items">

              {(selectedOrder.fulfillments || []).length === 0 ? (

                <p className="admin-muted">
                  {t('Пока нет данных')}
                </p>

              ) : (

                selectedOrder.fulfillments.map((fulfillment) => (

                  <div
                    className="admin-detail-item"
                    key={fulfillment.fulfillment_id}
                  >

                    <strong>
                      {fulfillment.store_name}
                    </strong>

                    <Status value={fulfillment.status} />

                  </div>

                ))

              )}

            </div>


            <div className="admin-detail-footer">

              <Button
                variant="outline"
                onClick={() => setSelectedOrder(null)}
              >
                {t('Закрыть')}
              </Button>

            </div>

          </div>

        </div>

      ) : null}

    </section>

  )

}
