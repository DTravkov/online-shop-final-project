# ER diagram

![ER diagram](er.png)

## Main entities

| Entity | What it stores | Key links |
| --- | --- | --- |
| `accounts` | Login, role (customer / seller / admin), balance | → `customers` or `sellers` |
| `customers` | Buyer profile and delivery address | — |
| `sellers` | Shop profile and rating | — |
| `products` | Name, price, stock, status | → `sellers` |
| `product_images` | Seller photos of a product (up to 6), order, file type and bytes | → `products` (deleted with the product) |
| `cart_items` | Products in a buyer's cart | → `customers`, `products` |
| `orders` | One checkout: total, payment status | → `customers` |
| `order_items` | Products in an order with saved price | → `orders`, `products`, `fulfillments` |
| `fulfillments` | Delivery status of one seller's part of an order | → `orders`, `sellers` |
| `seller_reviews` | Stars and comment for a shop | → `customers`, `sellers` |
| `wallet_transactions` | Deposits, payments, payouts, refunds | → `accounts`, `orders` |
| `telegram_links`, `telegram_notifications` | Telegram chat links and notification queue | → `accounts` |

Every table has its own primary key (`account_id`, `customer_id`, `order_id`, …); arrows show foreign keys.
