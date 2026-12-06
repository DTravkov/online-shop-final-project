import { t } from '../i18n.js'
import { useEffect, useState } from 'react'
import { apiFileUrl, apiGet, apiPost, apiPatch, formatDate, formatPrice, getErrorMessage } from '../api.js'
import { getProductVisual } from '../helpers.js'
import ProductPhotoManager from '../components/ProductPhotoManager.jsx'
import { Button, Field, Icon, ModalFrame, PageLoading, Status } from '../components/Common.jsx'

// Форма добавления или изменения товара.
function ProductForm({ product, onClose, onSave, busy }) {
  let startName = ''
  let startPrice = ''
  let startStock = 1

  if (product) {
    startName = product.product_name
    startPrice = product.price
    startStock = product.stock_quantity
  }

  const [name, setName] = useState(startName)
  const [price, setPrice] = useState(startPrice)
  const [stock, setStock] = useState(startStock)

  function submit(event) {
    event.preventDefault()

    const productData = {
      product_name: name.trim(),
      price: Number(price),
      stock_quantity: Number(stock),
    }

    onSave(productData)
  }

  return (
    <ModalFrame onClose={onClose}>
      <p className="eyebrow">{t('КАТАЛОГ МАГАЗИНА')}</p>
      <h2>{product ? t('Редактировать товар') : t('Новый товар')}</h2>

      <form className="form-stack" onSubmit={submit}>
        <Field label={t('Название товара')} value={name} onChange={(event) => setName(event.target.value)} required maxLength={150} placeholder={t('Например, Настольная лампа')} />
        <Field label={t('Цена, ₸')} type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required />
        <Field label={t('Количество на складе')} type="number" min="0" step="1" value={stock} onChange={(event) => setStock(event.target.value)} required />

        <div className="modal-actions">
          <Button variant="outline" onClick={onClose}>{t('Отмена')}</Button>
          <Button type="submit" disabled={busy}>{busy ? t('Сохраняем…') : t('Сохранить товар')}</Button>
        </div>
      </form>
    </ModalFrame>
  )
}

// Форма изменения профиля магазина.
function StoreProfileForm({ profile, onClose, onSave, busy }) {
  const [storeName, setStoreName] = useState(profile.store_name)
  const [email, setEmail] = useState(profile.email)
  const [phone, setPhone] = useState(profile.phone)

  function submit(event) {
    event.preventDefault()

    onSave({
      store_name: storeName.trim(),
      email: email.trim(),
      phone: phone.trim(),
    })
  }

  return (
    <ModalFrame onClose={onClose}>
      <p className="eyebrow">{t('НАСТРОЙКИ')}</p>
      <h2>{t('Профиль магазина')}</h2>

      <form className="form-stack" onSubmit={submit}>
        <Field label={t('Название магазина')} value={storeName} onChange={(event) => setStoreName(event.target.value)} required maxLength={100} />
        <Field label={t('Электронная почта')} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={100} />
        <Field label={t('Телефон')} value={phone} onChange={(event) => setPhone(event.target.value)} required maxLength={20} />
        <p className="form-hint">{t('Рейтинг магазина рассчитывается системой и не редактируется вручную.')}</p>

        <div className="modal-actions">
          <Button variant="outline" onClick={onClose}>{t('Отмена')}</Button>
          <Button type="submit" disabled={busy}>{busy ? t('Сохраняем…') : t('Сохранить')}</Button>
        </div>
      </form>
    </ModalFrame>
  )
}

// Кабинет продавца.
export default function SellerPage({ token, onCatalogChanged, showToast }) {
  const [tab, setTab] = useState('products')
  const [products, setProducts] = useState([])
  const [profile, setProfile] = useState(null)
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalType, setModalType] = useState('')
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [busy, setBusy] = useState(false)

  // Загрузить товары, профиль магазина и заказы продавца.
  async function loadSellerData() {
    setLoading(true)
    setError('')

    try {
      const productData = await apiGet('/seller/products?include_inactive=true', token)
      const profileData = await apiGet('/seller/profile', token)
      const orderData = await apiGet('/seller/orders', token)

      setProducts(productData)
      setProfile(profileData)
      setOrders(orderData)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }

    setLoading(false)
  }

  useEffect(() => {
    loadSellerData()
  }, [token])

  // Открыть форму для нового товара.
  function addNewProduct() {
    setSelectedProduct(null)
    setModalType('product')
  }

  // Открыть форму для изменения товара.
  function editProduct(product) {
    setSelectedProduct(product)
    setModalType('product')
  }

  // Сохранить новый товар или изменения товара.
  async function saveProduct(productData) {
    setBusy(true)
    setError('')

    try {
      let createdProduct = null
      if (selectedProduct) {
        await apiPatch('/seller/products/' + selectedProduct.product_id, productData, token)
      } else {
        createdProduct = await apiPost('/seller/products', productData, token)
      }

      await loadSellerData()
      onCatalogChanged()

      if (selectedProduct) {
        setModalType('')
        showToast(t('Товар обновлён'))
      } else {
        // Сразу предлагаем добавить фото к новому товару.
        setSelectedProduct(createdProduct)
        setModalType('photos')
        showToast(t('Товар добавлен. Теперь можно загрузить фото.'))
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }

    setBusy(false)
  }

  // Открыть окно фотографий товара.
  function editPhotos(product) {
    setSelectedProduct(product)
    setModalType('photos')
  }

  // Обновить товар в списке после изменения его фотографий.
  function photosChanged(updatedProduct) {
    setProducts((list) => list.map((item) => (item.product_id === updatedProduct.product_id ? updatedProduct : item)))
    onCatalogChanged()
  }

  // Снять товар с продажи или снова опубликовать его.
  async function changeProductStatus(product) {
    setBusy(true)
    setError('')

    try {
      await apiPatch('/seller/products/' + product.product_id, {
        is_active: !product.is_active,
      }, token)

      await loadSellerData()
      onCatalogChanged()

      if (product.is_active) {
        showToast(t('Товар снят с продажи'))
      } else {
        showToast(t('Товар снова опубликован'))
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }

    setBusy(false)
  }

  // Сохранить настройки магазина.
  async function saveStoreProfile(profileData) {
    setBusy(true)
    setError('')

    try {
      const updatedProfile = await apiPatch('/seller/profile', profileData, token)
      setProfile(updatedProfile)
      setModalType('')
      showToast(t('Профиль магазина сохранён'))
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }

    setBusy(false)
  }

  // Изменить статус заказа.
  async function changeOrderStatus(orderId, nextStatus) {
    setBusy(true)
    setError('')

    try {
      await apiPatch('/seller/orders/' + orderId + '/status', {
        order_status: nextStatus,
      }, token)

      await loadSellerData()
      showToast(t('Статус заказа обновлён'))
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }

    setBusy(false)
  }

  if (loading) {
    return <PageLoading label={t("Открываем кабинет продавца…")} />
  }

  let activeCount = 0
  for (let i = 0; i < products.length; i++) {
    if (products[i].is_active) {
      activeCount = activeCount + 1
    }
  }

  let storeName = t('Мой магазин')
  let rating = 0

  if (profile) {
    if (profile.store_name) {
      storeName = profile.store_name
    }
    if (profile.rating !== null && profile.rating !== undefined) {
      const profileRating = Number(profile.rating)
      if (Number.isFinite(profileRating)) {
        rating = profileRating
      }
    }
  }

  rating = Number(rating).toFixed(1)

  return (
    <section className="workspace-page seller-workspace">
      <div className="seller-page-heading">
        <div>
          <p className="eyebrow">{t('ПРОСТРАНСТВО ПРОДАВЦА')}</p>
          <h1>{t('Панель продавца')}</h1>
          <p>{t('Управляйте ассортиментом, заказами и результатами магазина.')}</p>
        </div>
        <div className="seller-page-actions">
          {profile ? <a className="seller-public-link" href={`#/shops/${profile.seller_id}`}><Icon name="arrow" /> {t('Публичная витрина')}</a> : null}
          <button className="seller-profile-button" onClick={() => setModalType('profile')}>
            <Icon name="edit" /> {t('Настроить магазин')}
          </button>
        </div>
      </div>

      <div className="seller-banner">
        <div className="seller-store-avatar">{String(storeName || 'M').slice(0, 1).toUpperCase()}</div>
        <div className="seller-store-copy">
          <p className="eyebrow">{t('ВАШ МАГАЗИН')}</p>
          <h2>{storeName}</h2>
          <p>{t('Ваш магазин — ваши правила. Управляйте товарами и заказами в одном месте.')}</p>
          {profile ? <span className="seller-store-id">{t('ID магазина')} · #{profile.seller_id}</span> : null}
        </div>
        <div className="seller-banner-rating">
          <span className="seller-live-dot" /> {t('КАБИНЕТ АКТИВЕН')}
          <strong>★ {rating}</strong>
          <small>{t('Рейтинг магазина')}</small>
        </div>
        <div className="seller-banner-mark">m.</div>
      </div>

      <div className="seller-stats">
        <div className="stat-card"><span>{t('Всего товаров')}</span><strong>{products.length}</strong><small>{t('В каталоге магазина')}</small></div>
        <div className="stat-card"><span>{t('Активные товары')}</span><strong>{activeCount}</strong><small>{t('Доступны покупателям')}</small></div>
        <div className="stat-card"><span>{t('Заказы')}</span><strong>{orders.length}</strong><small>{t('В последних записях')}</small></div>
        <div className="stat-card"><span>{t('Рейтинг')}</span><strong>★ {rating}</strong><small>{t('Оценка покупателей')}</small></div>
      </div>

      {error ? <div className="inline-error">{error}</div> : null}

      <div className="seller-workspace-toolbar">
        <div>
          <p className="eyebrow">{t('РАБОЧИЕ ИНСТРУМЕНТЫ')}</p>
          <h2>{tab === 'products' ? t('Управление товарами') : t('Заказы покупателей')}</h2>
        </div>
        <div className="workspace-tabs">
        <button className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>{t('Мои товары')} <span>{products.length}</span></button>
        <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>{t('Заказы')} <span>{orders.length}</span></button>
        </div>
      </div>

      {tab === 'products' ? (
        <div className="seller-product-section">
          <div className="section-heading compact-heading">
            <div>
              <h2>{t('Каталог магазина')}<span>.</span></h2>
              <p className="section-subtitle">{t('Добавляйте товары, меняйте цену и остатки.')}</p>
            </div>
            <Button onClick={addNewProduct}><Icon name="plus" /> {t("Добавить товар")}</Button>
          </div>

          {products.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icon name="box" /></div>
              <h3>{t('Здесь пока пусто')}</h3>
              <p>{t('Добавьте первый товар, чтобы начать продавать.')}</p>
              <Button onClick={addNewProduct}>{t('Добавить товар')} <Icon name="plus" /></Button>
            </div>
          ) : (
            <div className="seller-product-list">
              {products.map((product) => {
                const visual = getProductVisual(product.product_name)
                let rowClass = 'seller-product-row panel-card'
                let statusClass = 'status status-good'
                let statusText = t('Активен')

                if (!product.is_active) {
                  rowClass = rowClass + ' inactive-row'
                  statusClass = 'status status-muted'
                  statusText = t('Снят с продажи')
                }

                return (
                  <div className={rowClass} key={product.product_id}>
                    <div className={'seller-product-thumb ' + visual.className}>
                      {product.images && product.images.length > 0 ? (
                        <img src={apiFileUrl(product.images[0].url)} alt="" />
                      ) : visual.icon}
                    </div>
                    <div className="seller-product-main">
                      <strong>{product.product_name}</strong>
                      <span>{t("Артикул")} #{product.product_id} · {product.stock_quantity} {t("шт.")} {t("на складе")}</span>
                    </div>
                    <div className="seller-product-price">{formatPrice(product.price)}</div>
                    <span className={statusClass}>{statusText}</span>
                    <div className="seller-product-actions">
                      <button className="icon-action" onClick={() => editProduct(product)} title={t('Редактировать')}><Icon name="edit" /></button>
                      <button className="text-action" onClick={() => editPhotos(product)}>
                        {t('Фото')} · {product.images ? product.images.length : 0}
                      </button>
                      <button className="text-action" onClick={() => changeProductStatus(product)} disabled={busy}>
                        {product.is_active ? t('Снять с продажи') : t('Опубликовать')}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="seller-order-section"><p className="fulfillment-note">{t('Статус относится только к товарам вашего магазина.')}</p>
          {orders.length === 0 ? (
            <div className="empty-state"><h3>{t('Заказов пока нет')}</h3><p>{t('Новые заказы покупателей появятся здесь.')}</p></div>
          ) : null}

          {orders.map((order) => (
            <article className="order-card panel-card" key={order.order_id}>
              <div className="order-top">
                <div>
                  <p className="eyebrow">{t("ЗАКАЗ №")}{order.order_id}</p>
                  <span className="order-date">{formatDate(order.order_date)} · {order.customer_name}</span>
                </div>
                <div className="order-statuses"><Status value={order.order_status} /><Status value={order.payment_status} /></div>
              </div>

              <div className="order-product-list">
                {order.items.map((item) => {
                  const visual = getProductVisual(item.product_name)

                  return (
                    <div className="order-product" key={item.order_item_id}>
                      <div className={'order-product-icon ' + visual.className}>{visual.icon}</div>
                      <div>
                        <strong>{item.product_name}</strong>
                        <small>{item.quantity} {t("шт.")} × {formatPrice(item.unit_price)}</small>
                      </div>
                      <b>{formatPrice(item.subtotal)}</b>
                    </div>
                  )
                })}
              </div>

              <div className="order-bottom">
                <div><span>{t('К выплате за товары')}</span><strong>{formatPrice(order.seller_total)}</strong></div>
                <div className="order-actions">
                  {order.order_status === 'new' ? (
                    <Button variant="soft" onClick={() => changeOrderStatus(order.order_id, 'shipped')} disabled={busy}>{t('Отправить')}</Button>
                  ) : null}
                  {order.order_status === 'new' ? (
                    <Button variant="outline" onClick={() => changeOrderStatus(order.order_id, 'delivered')} disabled={busy}>{t('Доставлен')}</Button>
                  ) : null}
                  {order.order_status === 'shipped' ? (
                    <Button variant="outline" onClick={() => changeOrderStatus(order.order_id, 'delivered')} disabled={busy}>{t('Доставлен')}</Button>
                  ) : null}
                </div>
              </div>

              {order.delivery_address ? <p className="order-address"><Icon name="truck" /> {order.delivery_address}</p> : null}
            </article>
          ))}
        </div>
      )}

      {modalType === 'product' ? (
        <ProductForm product={selectedProduct} onClose={() => setModalType('')} onSave={saveProduct} busy={busy} />
      ) : null}

      {modalType === 'photos' && selectedProduct ? (
        <ProductPhotoManager
          product={selectedProduct}
          token={token}
          onChanged={photosChanged}
          onClose={() => setModalType('')}
        />
      ) : null}

      {modalType === 'profile' ? (
        profile ? <StoreProfileForm profile={profile} onClose={() => setModalType('')} onSave={saveStoreProfile} busy={busy} /> : null
      ) : null}
    </section>
  )
}
