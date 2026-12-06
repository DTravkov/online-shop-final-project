from pydantic import BaseModel

from app.repository.product_image import ProductImageRepository
from app.schemas.product import ProductImageRead
from app.utils.images import image_url


async def with_images[Schema: BaseModel](images: ProductImageRepository, products: list[Schema]) -> list[Schema]:
    """Fill `images` on product read schemas with one query for the whole list."""
    ids = await images.ids_by_product([product.product_id for product in products])
    return [
        product.model_copy(update={
            "images": [
                ProductImageRead(image_id=image_id, url=image_url(image_id))
                for image_id in ids.get(product.product_id, [])
            ],
        })
        for product in products
    ]
