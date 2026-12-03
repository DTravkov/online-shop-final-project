import hashlib
import json
import logging
from typing import Any

from pydantic import TypeAdapter, ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.schemas.product import CatalogProduct

logger = logging.getLogger(__name__)

CATALOG_CACHE_PREFIX = "mint-market:catalog:v1:"
CATALOG_CACHE_REVISION_KEY = f"{CATALOG_CACHE_PREFIX}revision"
CATALOG_CACHE_TTL_SECONDS = 30
CATALOG_PRODUCTS_ADAPTER = TypeAdapter(list[CatalogProduct])


async def read_catalog_cache(
    redis: Redis, params: dict[str, Any]
) -> tuple[list[CatalogProduct] | None, str | None]:
    try:
        revision = await redis.get(CATALOG_CACHE_REVISION_KEY)
        revision = revision.decode() if isinstance(revision, bytes) else (revision or "0")
        serialized_params = json.dumps(params, sort_keys=True, separators=(",", ":"))
        digest = hashlib.sha256(serialized_params.encode()).hexdigest()
        key = f"{CATALOG_CACHE_PREFIX}{revision}:{digest}"
        payload = await redis.get(key)
    except RedisError:
        logger.warning("Redis catalog cache read failed; querying PostgreSQL.", exc_info=True)
        return None, None

    if payload is None:
        return None, revision
    try:
        return CATALOG_PRODUCTS_ADAPTER.validate_json(payload), revision
    except ValidationError:
        logger.warning("Discarding invalid Redis catalog cache entry.", exc_info=True)
        return None, revision


async def write_catalog_cache(
    redis: Redis, params: dict[str, Any], products: list[CatalogProduct], revision: str | None
) -> None:
    if revision is None:
        return
    serialized_params = json.dumps(params, sort_keys=True, separators=(",", ":"))
    digest = hashlib.sha256(serialized_params.encode()).hexdigest()
    key = f"{CATALOG_CACHE_PREFIX}{revision}:{digest}"
    try:
        await redis.set(
            key,
            CATALOG_PRODUCTS_ADAPTER.dump_json(products),
            ex=CATALOG_CACHE_TTL_SECONDS,
        )
    except RedisError:
        logger.warning("Redis catalog cache write failed.", exc_info=True)


async def invalidate_catalog_cache(redis: Redis | None) -> None:
    if redis is None:
        return
    try:
        await redis.incr(CATALOG_CACHE_REVISION_KEY)
    except RedisError:
        logger.warning("Redis catalog cache invalidation failed.", exc_info=True)
