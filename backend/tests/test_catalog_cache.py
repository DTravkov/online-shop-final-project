import asyncio
from decimal import Decimal
from types import SimpleNamespace

from app.service.catalog import CatalogService
from app.utils.catalog_cache import invalidate_catalog_cache


class FakeRedis:
    def __init__(self):
        self.values = {}

    async def get(self, key):
        return self.values.get(key)

    async def set(self, key, value, ex):
        self.values[key] = value
        return True

    async def incr(self, key):
        value = int(self.values.get(key, b"0")) + 1
        self.values[key] = str(value).encode()
        return value


class FakeProducts:
    def __init__(self):
        self.search_count = 0
        self.price = Decimal("3.00")

    async def search_catalog(self, *_args):
        self.search_count += 1
        product = SimpleNamespace(
            product_id=1,
            product_name="Kettle",
            price=self.price,
            stock_quantity=2,
        )
        seller = SimpleNamespace(seller_id=4, store_name="Shop", rating=Decimal("4.5"))
        return [(product, seller)]


class FakeImages:
    def __init__(self):
        self.query_count = 0

    async def ids_by_product(self, product_ids):
        self.query_count += 1
        return {1: [7]}


def test_catalog_cache_avoids_queries_and_refreshes_after_invalidation():
    async def run():
        redis = FakeRedis()
        repository = FakeProducts()
        images = FakeImages()
        service = CatalogService(repository, redis, images)

        first = await service.list_products(None, None, False, "id", 0, 20)
        cached = await service.list_products(None, None, False, "id", 0, 20)
        assert first == cached
        assert repository.search_count == 1
        # Photos are part of the cached entry, so a cache hit needs no photo query either.
        assert [image.url for image in cached[0].images] == ["/catalog/images/7"]
        assert images.query_count == 1

        repository.price = Decimal("4.00")
        await invalidate_catalog_cache(redis)
        refreshed = await service.list_products(None, None, False, "id", 0, 20)
        assert refreshed[0].price == Decimal("4.00")
        assert repository.search_count == 2

    asyncio.run(run())
