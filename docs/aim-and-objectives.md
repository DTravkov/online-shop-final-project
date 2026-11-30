# Aim and objectives

## Problem

Ordinary buyers and small sellers in Kazakhstan need a simple marketplace.
Big platforms have strict seller rules or a complex interface, and many
peer-to-peer sites have no built-in balance, so payments are unsafe and hard to track.

## Aim

Build a simple online marketplace where buyers and sellers can trade safely,
pay from a built-in balance and get instant order updates in Telegram.

## Objectives

Each objective can be checked in the running system.

| # | Objective | How we check it | Status |
| --- | --- | --- | --- |
| 1 | Easy-to-use interface in 3 languages (RU, KZ, EN) | A new user registers and makes an order without help; the language switch changes all main pages | Done |
| 2 | Trackable order status for each seller | Buyer sees `new → shipped → delivered` for every shop in the order | Done |
| 3 | Built-in balance and payments | Buyer tops up, pays an order, seller gets the money, a cancelled order is refunded | Done |
| 4 | Instant Telegram notifications | Seller gets a message about a new order, buyer gets a message when the status changes | Done |
| 5 | Stable and tested system | CI runs lint and tests on every push; the live site `/api/health` returns `ok` | Done |
