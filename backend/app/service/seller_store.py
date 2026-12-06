from typing import Annotated

from fastapi import Depends

from app.exceptions import BusinessRuleViolation, PermissionDenied, RecordNotFound
from app.models.product import Product
from app.repository.account import AccountRepository, get_account_repository
from app.repository.cart_item import CartItemRepository, get_cart_item_repository
from app.repository.product import ProductRepository, get_product_repository
from app.repository.product_image import ProductImageRepository, get_product_image_repository
from app.repository.seller import SellerRepository, get_seller_repository
from app.schemas.product import ProductRead, SellerProductCreate, SellerProductUpdate
from app.schemas.seller import SellerProfileUpdate, SellerRead
from app.service.auth import change_account_email
from app.service.product_image import with_images
from app.utils.images import MAX_IMAGE_BYTES, MAX_IMAGES_PER_PRODUCT, detect_image_type


class SellerStoreService:
    """Store profile and product listings of the signed-in seller."""

    def __init__(
        self,
        sellers: SellerRepository,
        accounts: AccountRepository,
        products: ProductRepository,
        cart: CartItemRepository,
        images: ProductImageRepository,
    ):
        self.sellers = sellers
        self.accounts = accounts
        self.products = products
        self.cart = cart
        self.images = images

    async def _get_seller(self, seller_id: int):
        record = await self.sellers.get(seller_id)
        if record is None:
            raise RecordNotFound("Seller", seller_id)
        return record

    async def get_profile(self, seller_id: int) -> SellerRead:
        return SellerRead.model_validate(await self._get_seller(seller_id))

    async def update_profile(self, seller_id: int, data: SellerProfileUpdate) -> SellerRead:
        values = data.model_dump(exclude_none=True)
        async with self.sellers.transaction():
            record = await self._get_seller(seller_id)
            if "email" in values:
                account = await self.accounts.get_by_seller_id(seller_id)
                await change_account_email(self.accounts, account, values["email"])
            record = await self.sellers.update(record, values)
            return SellerRead.model_validate(record)

    async def list_products(
        self, seller_id: int, include_inactive: bool, offset: int, limit: int
    ) -> list[ProductRead]:
        records = await self.products.list_by_seller(seller_id, include_inactive, offset, limit)
        return await with_images(self.images, [ProductRead.model_validate(record) for record in records])

    async def _read(self, record: Product) -> ProductRead:
        return (await with_images(self.images, [ProductRead.model_validate(record)]))[0]

    async def _get_own_product(self, seller_id: int, product_id: int, for_update: bool = False) -> Product:
        if for_update:
            locked = await self.products.get_many_for_update([product_id])
            product = locked[0] if locked else None
        else:
            product = await self.products.get(product_id)
        if product is None:
            raise RecordNotFound("Product", product_id)
        if product.seller_id != seller_id:
            raise PermissionDenied(f"Product {product_id} belongs to another seller.")
        return product

    async def get_product(self, seller_id: int, product_id: int) -> ProductRead:
        return await self._read(await self._get_own_product(seller_id, product_id))

    async def create_product(self, seller_id: int, data: SellerProductCreate) -> ProductRead:
        async with self.products.transaction():
            record = await self.products.create({**data.model_dump(), "seller_id": seller_id})
            return ProductRead.model_validate(record)

    async def update_product(
        self, seller_id: int, product_id: int, data: SellerProductUpdate
    ) -> ProductRead:
        values = data.model_dump(exclude_none=True)
        async with self.products.transaction():
            record = await self._get_own_product(seller_id, product_id)
            record = await self.products.update(record, values)
            if not record.is_active:
                await self.cart.delete_for_product(product_id)
            return await self._read(record)

    async def withdraw_product(self, seller_id: int, product_id: int) -> None:
        """Take a product off sale. It stays in order history and leaves every cart."""
        async with self.products.transaction():
            record = await self._get_own_product(seller_id, product_id)
            await self.products.update(record, {"is_active": False})
            await self.cart.delete_for_product(product_id)

    async def add_image(self, seller_id: int, product_id: int, data: bytes) -> ProductRead:
        """Store a photo after checking its real format and size. The first photo becomes the main one."""
        if not data:
            raise BusinessRuleViolation("The photo file is empty.")
        if len(data) > MAX_IMAGE_BYTES:
            raise BusinessRuleViolation(f"A photo can be at most {MAX_IMAGE_BYTES // (1024 * 1024)} MB.")
        content_type = detect_image_type(data)
        if content_type is None:
            raise BusinessRuleViolation("Upload a JPEG, PNG, WebP or GIF image.")
        async with self.products.transaction():
            # The row lock makes the photo limit hold for concurrent uploads.
            product = await self._get_own_product(seller_id, product_id, for_update=True)
            if await self.images.count(product_id) >= MAX_IMAGES_PER_PRODUCT:
                raise BusinessRuleViolation(
                    f"A product can have at most {MAX_IMAGES_PER_PRODUCT} photos. Delete one first."
                )
            await self.images.create(product_id, content_type, data)
            return await self._read(product)

    async def _get_own_image(self, seller_id: int, product_id: int, image_id: int):
        product = await self._get_own_product(seller_id, product_id, for_update=True)
        image = await self.images.get(image_id)
        if image is None or image.product_id != product_id:
            raise RecordNotFound("Product photo", image_id)
        return product, image

    async def delete_image(self, seller_id: int, product_id: int, image_id: int) -> ProductRead:
        async with self.products.transaction():
            product, image = await self._get_own_image(seller_id, product_id, image_id)
            await self.images.delete(image)
            return await self._read(product)

    async def make_main_image(self, seller_id: int, product_id: int, image_id: int) -> ProductRead:
        """Move a photo to the front; the others keep their order."""
        async with self.products.transaction():
            product, image = await self._get_own_image(seller_id, product_id, image_id)
            records = await self.images.list(product_id)
            await self.images.set_order([image, *(record for record in records if record is not image)])
            return await self._read(product)


def get_seller_store_service(
    sellers: Annotated[SellerRepository, Depends(get_seller_repository)],
    accounts: Annotated[AccountRepository, Depends(get_account_repository)],
    products: Annotated[ProductRepository, Depends(get_product_repository)],
    cart: Annotated[CartItemRepository, Depends(get_cart_item_repository)],
    images: Annotated[ProductImageRepository, Depends(get_product_image_repository)],
) -> SellerStoreService:
    return SellerStoreService(sellers, accounts, products, cart, images)
