from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.schemas.order import FulfillmentStatus, OrderStatus, PaymentStatus


class TelegramStatus(BaseModel):
    enabled: bool
    linked: bool


class TelegramStart(BaseModel):
    url: str


class TelegramConfirmation(BaseModel):
    code: Annotated[str, Field(pattern=r"^[a-fA-F0-9]{12}$")]


class TelegramRedemption(BaseModel):
    envelope: Annotated[str, Field(min_length=60, max_length=256, pattern=r"^[A-Za-z0-9_-]+$")]


class TelegramRedemptionResult(BaseModel):
    code: str


class TelegramChatUpdate(BaseModel):
    start: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{59}$")]
    chat_id: Annotated[str, Field(pattern=r"^[1-9][0-9]{0,15}$")]


class TelegramOrderItem(BaseModel):
    product_name: str
    store_name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal


class TelegramSellerProgress(BaseModel):
    store_name: str
    status: FulfillmentStatus


class TelegramOrderDetails(BaseModel):
    """What the recipient already sees about the order on the website, read at delivery time."""

    audience: Literal["customer", "seller"]
    order_date: datetime
    order_status: OrderStatus
    payment_status: PaymentStatus
    delivery_address: str | None
    # The whole order for a customer; only the seller's own items for a seller.
    total_amount: Decimal
    items: list[TelegramOrderItem]
    # Customer messages: progress of each seller in the order.
    sellers: list[TelegramSellerProgress] = []
    # Seller messages: the buyer and this seller's own fulfillment status.
    customer_name: str | None = None
    seller_status: FulfillmentStatus | None = None


class TelegramAccountDetails(BaseModel):
    role: Literal["customer", "seller"]
    email: str
    # Customer full name or seller store name.
    name: str


class TelegramJob(BaseModel):
    notification_id: int
    lease_id: UUID
    chat_id: str
    order_id: int
    event: str
    # Optional so that older bots and queued jobs without details keep working.
    order: TelegramOrderDetails | None = None
    account: TelegramAccountDetails | None = None


class TelegramDeliveryResult(BaseModel):
    lease_id: UUID
    outcome: Literal["sent", "retry", "failed"]
    retry_after: Annotated[int, Field(ge=0, le=86400)] = 0
