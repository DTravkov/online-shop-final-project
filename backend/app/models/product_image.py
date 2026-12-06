from sqlalchemy import ForeignKey, Index, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class ProductImage(Base):
    """A seller's photo of a product. Products without photos use the storefront's default picture."""

    __tablename__ = "product_images"
    __table_args__ = (Index("ix_product_images_product_position", "product_id", "position"),)

    image_id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.product_id", ondelete="CASCADE"))
    # The lowest position is the main photo.
    position: Mapped[int] = mapped_column()
    content_type: Mapped[str] = mapped_column(String(20))
    # Deferred: listing images never loads their bytes.
    data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
