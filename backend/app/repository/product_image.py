# Methods named "list" shadow the builtin inside the class body; defer annotations.
from __future__ import annotations

from typing import Annotated

from fastapi import Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.product_image import ProductImage


class ProductImageRepository:
    """Writes run inside the product repository's transaction, which also refreshes the catalog cache."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def ids_by_product(self, product_ids: list[int]) -> dict[int, list[int]]:
        """Image ids per product, main photo first. Never loads the image bytes."""
        if not product_ids:
            return {}
        rows = await self.db.execute(
            select(ProductImage.product_id, ProductImage.image_id)
            .where(ProductImage.product_id.in_(product_ids))
            .order_by(ProductImage.product_id, ProductImage.position, ProductImage.image_id)
        )
        images: dict[int, list[int]] = {}
        for product_id, image_id in rows.all():
            images.setdefault(product_id, []).append(image_id)
        return images

    async def list(self, product_id: int) -> list[ProductImage]:
        result = await self.db.scalars(
            select(ProductImage).where(ProductImage.product_id == product_id)
            .order_by(ProductImage.position, ProductImage.image_id)
        )
        return list(result.all())

    async def get(self, image_id: int) -> ProductImage | None:
        return await self.db.get(ProductImage, image_id)

    async def get_content(self, image_id: int) -> tuple[bytes, str] | None:
        row = (
            await self.db.execute(
                select(ProductImage.data, ProductImage.content_type).where(ProductImage.image_id == image_id)
            )
        ).first()
        return (row.data, row.content_type) if row is not None else None

    async def count(self, product_id: int) -> int:
        return int(await self.db.scalar(
            select(func.count()).select_from(ProductImage).where(ProductImage.product_id == product_id)
        ) or 0)

    async def create(self, product_id: int, content_type: str, data: bytes) -> ProductImage:
        last = await self.db.scalar(
            select(func.max(ProductImage.position)).where(ProductImage.product_id == product_id)
        )
        record = ProductImage(
            product_id=product_id,
            position=0 if last is None else last + 1,
            content_type=content_type,
            data=data,
        )
        self.db.add(record)
        await self.db.flush()
        return record

    async def delete(self, record: ProductImage) -> None:
        await self.db.delete(record)
        await self.db.flush()

    async def set_order(self, records: list[ProductImage]) -> None:
        for position, record in enumerate(records):
            record.position = position
        await self.db.flush()


def get_product_image_repository(db: Annotated[AsyncSession, Depends(get_db)]) -> ProductImageRepository:
    return ProductImageRepository(db)
