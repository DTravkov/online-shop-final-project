import struct
import zlib

from conftest import add_product, login_admin, register_customer, register_seller


def png(red=255, green=0, blue=0) -> bytes:
    """A real 1x1 PNG."""
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    pixels = zlib.compress(bytes([0, red, green, blue]))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", pixels) + chunk(b"IEND", b"")


GIF = (  # A real 1x1 GIF.
    b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00"
    b",\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
)
JPEG_START = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00"
WEBP_START = b"RIFF\x24\x00\x00\x00WEBPVP8 "


def upload(seller, product_id, data, name="photo.png", content_type="image/png"):
    return seller.post(f"/seller/products/{product_id}/images", files={"file": (name, data, content_type)})


def image_ids(product):
    return [image["image_id"] for image in product["images"]]


def test_seller_photos_replace_the_default_picture_everywhere(api):
    seller = register_seller(api)
    product = add_product(seller, name="Lamp")
    assert product["images"] == []  # No photos: the storefront shows its default picture.
    assert api.get("/catalog/products").json()[0]["images"] == []  # Also warms the catalog cache.

    red = png()
    first = upload(seller, product["product_id"], red)
    assert first.status_code == 201, first.text
    [image] = first.json()["images"]
    assert image["url"] == f"/catalog/images/{image['image_id']}"

    photo = api.get(image["url"])
    assert photo.status_code == 200
    assert photo.content == red
    assert photo.headers["content-type"] == "image/png"
    assert photo.headers["x-content-type-options"] == "nosniff"
    assert "immutable" in photo.headers["cache-control"]

    second = upload(seller, product["product_id"], GIF, name="anim.gif", content_type="image/gif").json()
    first_id, second_id = image_ids(second)
    assert api.get(f"/catalog/images/{second_id}").headers["content-type"] == "image/gif"

    # Every view lists the photos main-first, and the cached catalog list is refreshed.
    assert image_ids(api.get("/catalog/products").json()[0]) == [first_id, second_id]
    assert image_ids(api.get(f"/catalog/products/{product['product_id']}").json()) == [first_id, second_id]
    assert image_ids(seller.get("/seller/products").json()[0]) == [first_id, second_id]

    main = seller.post(f"/seller/products/{product['product_id']}/images/{second_id}/main")
    assert main.status_code == 200
    assert image_ids(main.json()) == [second_id, first_id]
    assert image_ids(api.get("/catalog/products").json()[0]) == [second_id, first_id]

    deleted = seller.delete(f"/seller/products/{product['product_id']}/images/{second_id}")
    assert image_ids(deleted.json()) == [first_id]
    assert api.get(f"/catalog/images/{second_id}").status_code == 404
    seller.delete(f"/seller/products/{product['product_id']}/images/{first_id}")
    assert api.get("/catalog/products").json()[0]["images"] == []


def test_only_real_images_within_the_limits_are_accepted(api):
    seller = register_seller(api)
    product_id = add_product(seller)["product_id"]

    rejected = [
        (b"just text, named like a photo", "photo.png", "image/png", "JPEG, PNG, WebP or GIF"),
        (b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "x.svg",
         "image/svg+xml", "JPEG, PNG, WebP or GIF"),
        (b"", "empty.png", "image/png", "empty"),
        (JPEG_START + b"\x00" * (2 * 1024 * 1024), "big.jpg", "image/jpeg", "at most 2 MB"),
    ]
    for data, name, content_type, message in rejected:
        response = upload(seller, product_id, data, name, content_type)
        assert response.status_code == 400, name
        assert message in response.json()["detail"], name

    # The format comes from the file itself, not from the name or Content-Type the browser sent.
    webp = upload(seller, product_id, WEBP_START + b"\x00" * 32, "photo.png", "application/octet-stream")
    assert webp.status_code == 201
    webp_id = image_ids(webp.json())[0]
    assert api.get(f"/catalog/images/{webp_id}").headers["content-type"] == "image/webp"
    assert upload(seller, product_id, JPEG_START + b"\x00" * (2 * 1024 * 1024 - len(JPEG_START))).status_code == 201

    for _ in range(4):
        assert upload(seller, product_id, png()).status_code == 201
    over_limit = upload(seller, product_id, png())
    assert over_limit.status_code == 400
    assert "at most 6 photos" in over_limit.json()["detail"]
    assert upload(seller, product_id, b"", content_type="image/png").status_code == 400


def test_photos_belong_to_their_seller(api):
    owner = register_seller(api)
    other = register_seller(api, email="other@test.local", store_name="Other")
    buyer = register_customer(api)
    mine = add_product(owner)["product_id"]
    theirs = add_product(other)["product_id"]
    my_photo = image_ids(upload(owner, mine, png()).json())[0]
    their_photo = image_ids(upload(other, theirs, png()).json())[0]

    assert upload(other, mine, png()).status_code == 403
    assert other.delete(f"/seller/products/{mine}/images/{my_photo}").status_code == 403
    assert other.post(f"/seller/products/{mine}/images/{my_photo}/main").status_code == 403
    # A photo id from another product is not found through this product.
    assert owner.delete(f"/seller/products/{mine}/images/{their_photo}").status_code == 404
    assert owner.post(f"/seller/products/{mine}/images/{their_photo}/main").status_code == 404
    assert upload(buyer, mine, png()).status_code == 403
    assert api.post(f"/seller/products/{mine}/images", files={"file": ("a.png", png(), "image/png")}).status_code == 401
    assert upload(owner, 999999, png()).status_code == 404
    assert api.get("/catalog/images/999999").status_code == 404
    assert image_ids(owner.get(f"/seller/products/{mine}").json()) == [my_photo]


def test_photos_stay_with_withdrawn_products_and_go_with_deleted_ones(api):
    seller = register_seller(api)
    admin = login_admin(api)
    product_id = add_product(seller)["product_id"]
    photo_id = image_ids(upload(seller, product_id, png()).json())[0]

    assert seller.delete(f"/seller/products/{product_id}").status_code == 204
    assert api.get(f"/catalog/images/{photo_id}").status_code == 200  # Order history can still show it.
    withdrawn = seller.get("/seller/products", params={"include_inactive": True}).json()[0]
    assert image_ids(withdrawn) == [photo_id]

    assert admin.delete(f"/products/{product_id}").status_code == 204
    assert api.get(f"/catalog/images/{photo_id}").status_code == 404
