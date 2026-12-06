import { t } from '../i18n.js'
import { useState } from 'react'
import { apiDelete, apiFileUrl, apiPost, apiUpload, getErrorMessage } from '../api.js'
import { getProductGallery, getProductVisual } from '../helpers.js'
import { Button, ModalFrame } from './Common.jsx'

// Те же ограничения, что проверяет Backend.
export const MAX_PHOTOS = 6
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

// Окно «Фото товара» в кабинете продавца: загрузка, выбор главного фото и удаление.
// Пока у товара нет своих фото, покупатели видят картинку по умолчанию.
export default function ProductPhotoManager({ product, token, onChanged, onClose }) {
  const [current, setCurrent] = useState(product)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const images = current.images || []
  const visual = getProductVisual(current.product_name)
  const fallback = '/images/fallbacks/' + visual.className.replace('visual-', '') + '.svg'
  const defaultPicture = getProductGallery({ ...current, images: [] }).images[0] || fallback
  const basePath = '/seller/products/' + current.product_id + '/images'

  function update(updatedProduct) {
    setCurrent(updatedProduct)
    onChanged(updatedProduct)
  }

  // Загрузить выбранные файлы по одному, пропуская неподходящие.
  async function uploadFiles(event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length === 0) return

    setBusy(true)
    setError('')
    const problems = []
    let count = images.length
    let latest = null

    for (const file of files) {
      if (count >= MAX_PHOTOS) {
        problems.push(t('Можно добавить не больше 6 фото'))
        break
      }
      if (!PHOTO_TYPES.includes(file.type)) {
        problems.push(t('Нужен файл JPG, PNG, WebP или GIF: ') + file.name)
        continue
      }
      if (file.size > MAX_PHOTO_BYTES) {
        problems.push(t('Файл больше 2 МБ: ') + file.name)
        continue
      }
      try {
        latest = await apiUpload(basePath, file, token)
        count = (latest.images || []).length
      } catch (requestError) {
        problems.push(file.name + ': ' + getErrorMessage(requestError))
      }
    }

    if (latest) update(latest)
    setError(problems.join(' · '))
    setBusy(false)
  }

  async function changePhoto(action) {
    setBusy(true)
    setError('')
    try {
      update(await action())
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
    setBusy(false)
  }

  function makeMain(image) {
    changePhoto(() => apiPost(basePath + '/' + image.image_id + '/main', undefined, token))
  }

  function removePhoto(image) {
    changePhoto(() => apiDelete(basePath + '/' + image.image_id, token))
  }

  return (
    <ModalFrame onClose={onClose}>
      <div className="photo-manager">
        <p className="eyebrow">{t('ФОТО ТОВАРА')}</p>
        <h2>{current.product_name}</h2>
        <p className="form-hint photo-manager-hint">
          {t('До 6 фото: JPG, PNG, WebP или GIF, до 2 МБ каждое.')}{' '}
          {t('Первое фото — главное в каталоге.')}
        </p>

        {error ? <div className="inline-error" role="alert">{error}</div> : null}

        <div className="photo-manager-grid">
          {images.length === 0 ? (
            <figure className={'photo-manager-item photo-manager-default ' + visual.className}>
              <img src={defaultPicture} alt="" onError={(event) => { event.currentTarget.src = fallback }} />
              <figcaption>{t('Сейчас покупатели видят картинку по умолчанию')}</figcaption>
            </figure>
          ) : null}

          {images.map((image, index) => (
            <figure className={'photo-manager-item' + (index === 0 ? ' is-main' : '')} key={image.image_id}>
              <img src={apiFileUrl(image.url)} alt={t('Фото товара') + ' ' + (index + 1)} />
              {index === 0 ? (
                <span className="photo-main-badge">{t('Главное')}</span>
              ) : (
                <button type="button" className="photo-make-main" onClick={() => makeMain(image)} disabled={busy}>
                  {t('Сделать главным')}
                </button>
              )}
              <button
                type="button"
                className="photo-delete"
                onClick={() => removePhoto(image)}
                disabled={busy}
                aria-label={t('Удалить фото') + ' ' + (index + 1)}
                title={t('Удалить фото')}
              >
                ×
              </button>
            </figure>
          ))}

          {images.length < MAX_PHOTOS ? (
            <label className={'photo-upload-tile' + (busy ? ' is-busy' : '')}>
              <input
                type="file"
                accept={PHOTO_TYPES.join(',')}
                multiple
                onChange={uploadFiles}
                disabled={busy}
                aria-label={t('Добавить фото')}
              />
              <span className="photo-upload-plus" aria-hidden="true">+</span>
              <span>{busy ? t('Загружаем…') : t('Добавить фото')}</span>
            </label>
          ) : null}
        </div>

        <div className="modal-actions photo-manager-actions">
          <span className="photo-counter">{images.length} / {MAX_PHOTOS}</span>
          <Button onClick={onClose} disabled={busy}>{t('Готово')}</Button>
        </div>
      </div>
    </ModalFrame>
  )
}
