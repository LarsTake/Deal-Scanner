import os

os.environ["DEAL_SCANNER_DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["DEAL_SCANNER_AUTO_CREATE_DB"] = "true"
os.environ["DEAL_SCANNER_AUTH_MODE"] = "development"

from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

from deal_scanner_api.main import app
from fastapi.testclient import TestClient


def test_sold_research_review_validation_dedup_and_separate_estimates() -> None:
    with TestClient(app, client=("sold-research-tests", 50000)) as client:
        imported = client.post(
            "/api/v1/imports/manual",
            json={
                "platform": "kleinanzeigen",
                "externalId": "sold-target",
                "url": "https://www.kleinanzeigen.de/s-anzeige/target/998-1-1",
                "title": "Icy Dock MB522SP gebraucht",
                "description": "gebraucht",
                "price": "10",
                "shippingCost": "0",
                "currency": "EUR",
                "categoryProfile": "general",
            },
        )
        assert imported.status_code == 201, imported.text
        listing_id = imported.json()["listing"]["id"]
        endpoint = f"/api/v1/listings/{listing_id}/sold-research"
        summary = client.get(endpoint).json()
        assert summary["automaticSalesStatus"] == "not_connected_requires_ebay_approval"
        assert summary["supported"] is True
        query = parse_qs(urlsplit(summary["soldSearchUrl"]).query)
        assert query["LH_Sold"] == ["1"] and query["LH_Complete"] == ["1"]
        sale = {
            "sourceUrl": "https://www.ebay.de/itm/123456789001",
            "title": "Icy Dock MB522SP gebraucht",
            "price": "100",
            "shipping": "5",
            "currency": "EUR",
            "condition": "used",
            "soldAt": (datetime.now(UTC) - timedelta(days=2)).isoformat(),
            "actualPriceKnown": True,
        }
        invalid = [
            {"actualPriceKnown": False},
            {"title": "Icy Dock MB982SP gebraucht"},
            {"condition": "new"},
            {"currency": "USD"},
            {"sourceUrl": "https://evil.example/itm/123456789001"},
            {"sourceUrl": "https://www.ebay.de@evil.example/itm/123456789001"},
            {"sourceUrl": "https://[invalid"},
            {"sourceUrl": "https://www.ebay.de/sch/i.html"},
            {"soldAt": (datetime.now(UTC) + timedelta(days=1)).isoformat()},
            {"soldAt": (datetime.now(UTC) - timedelta(days=91)).isoformat()},
            {"soldAt": "2026-01-01T12:00:00"},
            {"shipping": None},
            {"price": "-1"},
        ]
        for patch in invalid:
            response = client.post(endpoint, json=sale | patch)
            assert response.status_code == 422, (patch, response.text)
        for i, price in enumerate([100, 110, 120]):
            response = client.post(
                endpoint,
                json=sale
                | {
                    "sourceUrl": f"https://www.ebay.de/itm/product/{123456789001 + i}?tracking=discard",
                    "price": str(price),
                },
            )
            assert response.status_code == 201, response.text
        repeat = client.post(endpoint, json=sale | {"sourceUrl": "https://www.ebay.com/itm/123456789001"})
        assert repeat.status_code == 201
        active = client.post(
            f"/api/v1/listings/{listing_id}/market-research",
            json={
                "candidates": [
                    {
                        "platform": "ebay",
                        "url": f"https://www.ebay.de/itm/{223456789001 + i}",
                        "title": sale["title"],
                        "price": str(800 + i * 100),
                    }
                    for i in range(3)
                ]
            },
        )
        assert active.status_code == 200, active.text
        summary = client.get(endpoint).json()
        assert summary["sales"]["median"] == "115.00"
        assert summary["advertised"]["median"] == "900.00"
        assert summary["sales"]["observationCount"] == summary["manualSaleCount"] == 3
        rows = client.get("/api/v1/price-observations", params={"listingId": listing_id}).json()
        sales = [row for row in rows if row["metadata"].get("researchVersion") == "sold-manual-v1"]
        assert len(sales) == 3
        assert all(row["observationKind"] == "manualSold" and not row["metadata"]["verifiedSale"] for row in sales)
        detail = client.get(f"/api/v1/listings/{listing_id}").json()
        assert detail["marketValueMedian"] == "115.00"
        assert len([row for row in detail["comparisonObservations"] if row["observationKind"] == "manualSold"]) == 3
        # The same eBay item must not also count as an independent active offer,
        # even when its active URL includes a title slug.
        client.post(
            f"/api/v1/listings/{listing_id}/market-research",
            json={
                "candidates": [
                    {
                        "platform": "ebay",
                        "url": "https://www.ebay.de/itm/a-title/123456789001",
                        "title": sale["title"],
                        "price": "990",
                    }
                ]
            },
        )
        assert client.get(endpoint).json()["advertised"]["observationCount"] == 3
        other = {"X-Development-User": "11111111-1111-4111-8111-111111111111"}
        assert client.get(endpoint, headers=other).status_code == 404
        assert client.post(endpoint, headers=other, json=sale).status_code == 404
