
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import AdminPage from '../pages/AdminPage.jsx'
import { setLanguage } from '../i18n.js'


// Подменяем fetch, чтобы тест не обращался к настоящему Backend.
function mockAdminApi(routes) {

  const fetchMock = vi.fn(async (url, options = {}) => {

    const requestUrl = new URL(url, 'http://localhost')
    const method = options.method || 'GET'
    const path = requestUrl.pathname.replace(/^\/api/, '')

    const handler = routes[method + ' ' + path]

    if (!handler) {

      return new Response(
        JSON.stringify({
          detail: 'No test route for ' + method + ' ' + path
        }),
        { status: 404 }
      )

    }

    let body

    if (options.body) {
      body = JSON.parse(options.body)
    }

    const result = typeof handler === 'function'
      ? handler(body, requestUrl)
      : handler

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        'Content-Type': 'application/json'
      }
    })

  })

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock

}


afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})


describe('AdminPage', () => {

  it('loads dashboard data, opens order details and updates payment status', async () => {

    setLanguage('ru')

    const user = userEvent.setup()


    // Тестовая статистика.
    const summary = {

      users: {
        accounts: 12,
        customers: 8,
        sellers: 4,
      },

      products: {
        total: 24,
        active: 20,
        out_of_stock: 4,
      },

      orders: {

        total: 2,

        by_order_status: {
          new: 1,
          partially_shipped: 0,
          shipped: 0,
          partially_delivered: 0,
          delivered: 1,
          cancelled: 0,
        },

        by_payment_status: {
          pending: 1,
          paid: 1,
          refunded: 0,
        },

        items_sold: 3,
        paid_revenue: '30000.00',
        average_paid_order: '30000.00',

      },

    }


    // Тестовый заказ.
    let order = {

      order_id: 42,
      customer_id: 5,
      order_date: '2026-11-30T12:00:00Z',
      total_amount: '15000.00',
      order_status: 'new',
      payment_status: 'pending',
      delivery_address: 'Almaty, Abay 1',

    }


    // Подробная информация о заказе.
    const orderDetails = {

      ...order,

      items: [
        {
          order_item_id: 1,
          product_id: 10,
          product_name: 'Test Headphones',
          seller_id: 3,
          store_name: 'Audio Store',
          quantity: 1,
          unit_price: '15000.00',
          subtotal: '15000.00',
        },
      ],

      fulfillments: [
        {
          fulfillment_id: 7,
          seller_id: 3,
          store_name: 'Audio Store',
          status: 'new',
        },
      ],

    }


    // Создаём тестовые ответы Backend.
    const fetchMock = mockAdminApi({

      'GET /admin/analytics/summary': summary,

      'GET /admin/analytics/top-products': [
        {
          product_id: 10,
          product_name: 'Test Headphones',
          seller_id: 3,
          store_name: 'Audio Store',
          units_sold: 5,
          revenue: '75000.00',
        },
      ],

      'GET /admin/orders': () => [order],

      'GET /admin/orders/42': () => ({
        ...orderDetails,
        ...order
      }),

      'PATCH /admin/orders/42/payment-status': (body) => {

        order = {
          ...order,
          payment_status: body.payment_status
        }

        return order

      },

    })


    // Подтверждаем действия администратора.
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    const showToast = vi.fn()


    // Открываем административную страницу.
    render(
      <AdminPage
        token="admin-test-token"
        showToast={showToast}
      />
    )


    // Проверяем загрузку панели.
    expect(
      await screen.findByRole('heading', {
        name: 'Панель администратора'
      })
    ).toBeInTheDocument()


    // Проверяем статистику.
    expect(
      screen.getByText('12', {
        exact: true
      })
    ).toBeInTheDocument()


    // Проверяем популярные товары.
    expect(
      await screen.findByText('Test Headphones')
    ).toBeInTheDocument()


    // Проверяем загрузку заказов.
    expect(
      await screen.findByText('#42')
    ).toBeInTheDocument()


    // Открываем подробную информацию.
    await user.click(
      screen.getByRole('button', {
        name: 'Подробнее'
      })
    )


    await waitFor(() => {

      expect(
        screen.getAllByText('Test Headphones').length
      ).toBeGreaterThan(1)

      expect(
        screen.getAllByText('Audio Store').length
      ).toBeGreaterThan(1)

    })


    // Закрываем подробности заказа.
    await user.click(
      screen.getAllByRole('button', {
        name: 'Закрыть'
      })[0]
    )


    // Отмечаем заказ оплаченным.
    await user.click(
      screen.getByRole('button', {
        name: 'Отметить оплаченным'
      })
    )


    // Проверяем запрос на изменение оплаты.
    await waitFor(() => {

      const requests = fetchMock.mock.calls.map(([url, options = {}]) => ({

        url: new URL(url, 'http://localhost'),
        options

      }))


      const paymentRequest = requests.find((request) => {

        return request.options.method === 'PATCH'
          && request.url.pathname === '/api/admin/orders/42/payment-status'

      })


      expect(paymentRequest).toBeDefined()

      expect(
        JSON.parse(paymentRequest.options.body)
      ).toEqual({
        payment_status: 'paid'
      })


      // Проверяем JWT.
      expect(
        paymentRequest.options.headers.Authorization
      ).toBe('Bearer admin-test-token')

    })


    // Проверяем подтверждение действия.
    expect(window.confirm).toHaveBeenCalled()


    // Проверяем уведомление.
    expect(showToast).toHaveBeenCalledWith(
      'Статус оплаты обновлён'
    )

  })

})
