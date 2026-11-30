from decimal import Decimal
from typing import Annotated

from fastapi import Depends

from app.models.account import Account
from app.models.telegram import TelegramNotification
from app.repository.customer import CustomerRepository, get_customer_repository
from app.repository.fulfillment import FulfillmentRepository, get_fulfillment_repository
from app.repository.order import OrderRepository, get_order_repository
from app.repository.order_item import OrderItemRepository, get_order_item_repository
from app.repository.seller import SellerRepository, get_seller_repository
from app.repository.telegram import TelegramRepository, get_telegram_repository
from app.schemas.telegram import (
    TelegramAccountDetails,
    TelegramOrderDetails,
    TelegramOrderItem,
    TelegramSellerProgress,
)

SELLER_EVENTS = {"seller_new_order"}
# Events named after the order status they announce.
STATUS_EVENTS = {"partially_shipped", "shipped", "partially_delivered", "delivered", "cancelled"}
CUSTOMER_EVENTS = STATUS_EVENTS | {"paid"}


class TelegramDetailsService:
    """Reads current order and account data for a queued notification, without storing any of it.

    Details are returned only while the chat still belongs to the account the job was queued for,
    and only if that account takes part in the order, so an unlinked or reused chat gets the short
    message without order data. A status message whose status the order has already left also
    goes out short, so delayed delivery never shows details that contradict its headline.
    """

    def __init__(
        self,
        telegram: TelegramRepository,
        orders: OrderRepository,
        order_items: OrderItemRepository,
        fulfillments: FulfillmentRepository,
        customers: CustomerRepository,
        sellers: SellerRepository,
    ):
        self.telegram = telegram
        self.orders = orders
        self.order_items = order_items
        self.fulfillments = fulfillments
        self.customers = customers
        self.sellers = sellers

    async def for_job(
        self, job: TelegramNotification,
    ) -> tuple[TelegramOrderDetails | None, TelegramAccountDetails | None]:
        if job.event not in SELLER_EVENTS | CUSTOMER_EVENTS | {"link_success"}:
            return None, None
        recipient = await self.telegram.original_recipient(job)
        if recipient is None:
            return None, None
        if job.event == "link_success":
            return None, await self._account(recipient)
        return await self._order(job, recipient), None

    async def _account(self, account: Account) -> TelegramAccountDetails | None:
        if account.role == "customer" and account.customer_id is not None:
            customer = await self.customers.get(account.customer_id)
            name = customer.full_name if customer is not None else None
        elif account.role == "seller" and account.seller_id is not None:
            seller = await self.sellers.get(account.seller_id)
            name = seller.store_name if seller is not None else None
        else:
            return None
        if name is None:
            return None
        return TelegramAccountDetails(role=account.role, email=account.email, name=name)

    async def _order(self, job: TelegramNotification, account: Account) -> TelegramOrderDetails | None:
        order = await self.orders.get(job.order_id)
        if order is None:
            return None
        progress = await self.fulfillments.list_for_orders([order.order_id])

        if job.event in SELLER_EVENTS:
            seller_id = account.seller_id
            own = next((record for record, _seller in progress if record.seller_id == seller_id), None)
            if account.role != "seller" or own is None:
                return None
            rows = await self.order_items.list_details([order.order_id], seller_id=seller_id)
            customer = await self.customers.get(order.customer_id)
            items = [self._item(item, product, seller) for item, product, seller in rows]
            return TelegramOrderDetails(
                audience="seller",
                order_date=order.order_date,
                order_status=order.order_status,
                payment_status=order.payment_status,
                delivery_address=order.delivery_address,
                total_amount=sum((item.subtotal for item in items), Decimal("0.00")),
                items=items,
                customer_name=customer.full_name if customer is not None else None,
                seller_status=own.status,
            )

        if account.role != "customer" or account.customer_id != order.customer_id:
            return None
        if job.event in STATUS_EVENTS and order.order_status != job.event:
            # A later status change is queued after this job and will carry the current details.
            return None
        rows = await self.order_items.list_details([order.order_id])
        return TelegramOrderDetails(
            audience="customer",
            order_date=order.order_date,
            order_status=order.order_status,
            payment_status=order.payment_status,
            delivery_address=order.delivery_address,
            total_amount=order.total_amount,
            items=[self._item(item, product, seller) for item, product, seller in rows],
            sellers=[
                TelegramSellerProgress(store_name=seller.store_name, status=record.status)
                for record, seller in progress
            ],
        )

    @staticmethod
    def _item(item, product, seller) -> TelegramOrderItem:
        return TelegramOrderItem(
            product_name=product.product_name,
            store_name=seller.store_name,
            quantity=item.quantity,
            unit_price=item.unit_price,
            subtotal=item.unit_price * item.quantity,
        )


def get_telegram_details_service(
    telegram: Annotated[TelegramRepository, Depends(get_telegram_repository)],
    orders: Annotated[OrderRepository, Depends(get_order_repository)],
    order_items: Annotated[OrderItemRepository, Depends(get_order_item_repository)],
    fulfillments: Annotated[FulfillmentRepository, Depends(get_fulfillment_repository)],
    customers: Annotated[CustomerRepository, Depends(get_customer_repository)],
    sellers: Annotated[SellerRepository, Depends(get_seller_repository)],
) -> TelegramDetailsService:
    return TelegramDetailsService(telegram, orders, order_items, fulfillments, customers, sellers)
