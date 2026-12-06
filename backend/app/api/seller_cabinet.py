from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status

from app.schemas.order import FulfillmentStatus, OrderStatusUpdate, SellerOrderRead
from app.schemas.product import ProductRead, SellerProductCreate, SellerProductUpdate
from app.schemas.seller import SellerProfileUpdate, SellerRead
from app.service.auth import SellerAccount
from app.service.seller_order import SellerOrderService, get_seller_order_service
from app.service.seller_store import SellerStoreService, get_seller_store_service
from app.utils.images import MAX_IMAGE_BYTES

router = APIRouter(prefix="/seller", tags=["seller cabinet"])
StoreServiceDep = Annotated[SellerStoreService, Depends(get_seller_store_service)]
OrderServiceDep = Annotated[SellerOrderService, Depends(get_seller_order_service)]


# --- Store profile ---------------------------------------------------------------

@router.get("/profile", response_model=SellerRead)
async def get_profile(account: SellerAccount, service: StoreServiceDep):
    """Store profile, including the current rating."""
    return await service.get_profile(account.seller_id)


@router.patch("/profile", response_model=SellerRead)
async def update_profile(data: SellerProfileUpdate, account: SellerAccount, service: StoreServiceDep):
    return await service.update_profile(account.seller_id, data)


# --- Products --------------------------------------------------------------------

@router.get("/products", response_model=list[ProductRead])
async def list_products(
    account: SellerAccount,
    service: StoreServiceDep,
    include_inactive: Annotated[bool, Query(description="Also list withdrawn products")] = False,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
):
    return await service.list_products(account.seller_id, include_inactive, offset, limit)


@router.post("/products", response_model=ProductRead, status_code=status.HTTP_201_CREATED)
async def create_product(data: SellerProductCreate, account: SellerAccount, service: StoreServiceDep):
    return await service.create_product(account.seller_id, data)


@router.get("/products/{product_id}", response_model=ProductRead)
async def get_product(product_id: int, account: SellerAccount, service: StoreServiceDep):
    return await service.get_product(account.seller_id, product_id)


@router.patch("/products/{product_id}", response_model=ProductRead)
async def update_product(
    product_id: int, data: SellerProductUpdate, account: SellerAccount, service: StoreServiceDep
):
    """Change name, price, or stock. Send is_active=true to put a product back on sale."""
    return await service.update_product(account.seller_id, product_id, data)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def withdraw_product(product_id: int, account: SellerAccount, service: StoreServiceDep):
    """Take a product off sale. It remains in order history."""
    await service.withdraw_product(account.seller_id, product_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Product photos --------------------------------------------------------------

@router.post(
    "/products/{product_id}/images", response_model=ProductRead, status_code=status.HTTP_201_CREATED,
)
async def upload_product_image(
    product_id: int,
    account: SellerAccount,
    service: StoreServiceDep,
    file: Annotated[UploadFile, File(description="JPEG, PNG, WebP or GIF, up to 2 MB")],
):
    """Add a photo, up to 6 per product. The first photo is the main one in the catalog."""
    # Read one byte past the limit so an oversized file is rejected without reading all of it.
    data = await file.read(MAX_IMAGE_BYTES + 1)
    return await service.add_image(account.seller_id, product_id, data)


@router.post("/products/{product_id}/images/{image_id}/main", response_model=ProductRead)
async def make_main_product_image(product_id: int, image_id: int, account: SellerAccount, service: StoreServiceDep):
    """Show this photo first in the catalog."""
    return await service.make_main_image(account.seller_id, product_id, image_id)


@router.delete("/products/{product_id}/images/{image_id}", response_model=ProductRead)
async def delete_product_image(product_id: int, image_id: int, account: SellerAccount, service: StoreServiceDep):
    """Delete a photo. Without photos the product shows the default picture again."""
    return await service.delete_image(account.seller_id, product_id, image_id)


# --- Orders ----------------------------------------------------------------------

@router.get("/orders", response_model=list[SellerOrderRead])
async def list_orders(
    account: SellerAccount,
    service: OrderServiceDep,
    order_status: FulfillmentStatus | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
):
    """Seller fulfillments, newest first. The status filter applies to this seller only."""
    return await service.list_orders(account.seller_id, order_status, offset, limit)


@router.get("/orders/{order_id}", response_model=SellerOrderRead)
async def get_order(order_id: int, account: SellerAccount, service: OrderServiceDep):
    return await service.get_order(account.seller_id, order_id)


@router.patch("/orders/{order_id}/status", response_model=SellerOrderRead)
async def update_order_status(
    order_id: int, data: OrderStatusUpdate, account: SellerAccount, service: OrderServiceDep
):
    """Allowed: new → shipped, new → delivered, shipped → delivered."""
    return await service.update_status(account.seller_id, order_id, data)
