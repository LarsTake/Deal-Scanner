"""User-reviewed sold evidence. Never represents this input as API-verified sales."""

import re
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from urllib.parse import urlencode, urlsplit
from uuid import UUID

from deal_scanner_core.market_identity import model_identity
from deal_scanner_core.models import CamelModel
from deal_scanner_scoring import MarketValueEngine, PriceObservation
from fastapi import APIRouter, HTTPException
from pydantic import AwareDatetime, Field
from sqlalchemy import select

from .audit import record_audit_event
from .comparison_service import condition_group, select_comparisons
from .context import Context
from .db_models import ListingRow, PriceObservationRow
from .market_service import evaluate_listing_record
from .schemas import MarketEstimateResponse

router = APIRouter(tags=["market-research"])
SOLD_VERSION = "sold-manual-v1"


class SoldEvidence(CamelModel):
    source_url: str = Field(max_length=2000)
    title: str = Field(min_length=3, max_length=500)
    price: Decimal = Field(gt=0, le=1_000_000)
    shipping: Decimal = Field(ge=0, le=10000)
    currency: str = Field(default="EUR", pattern="^[A-Z]{3}$")
    condition: str = Field(pattern="^(new|used|damaged|unknown)$")
    sold_at: AwareDatetime
    actual_price_known: bool


class ResearchSummary(CamelModel):
    query: str
    supported: bool
    sold_search_url: str
    product_research_url: str = "https://www.ebay.de/sh/research"
    automatic_sales_status: str = "not_connected_requires_ebay_approval"
    sales: MarketEstimateResponse
    advertised: MarketEstimateResponse
    oldest_sale_at: datetime | None = None
    newest_sale_at: datetime | None = None
    manual_sale_count: int = 0


async def owned_listing(listing_id: UUID, context: Context, *, lock: bool = False) -> ListingRow:
    query = select(ListingRow).where(ListingRow.id == listing_id, ListingRow.workspace_id == context.workspace_id)
    listing = await context.session.scalar(query.with_for_update() if lock else query)
    if listing is None:
        raise HTTPException(404, "listing not found")
    return listing


@router.get("/listings/{listing_id}/sold-research", response_model=ResearchSummary)
async def summary(listing_id: UUID, context: Context) -> ResearchSummary:
    listing = await owned_listing(listing_id, context)
    selection = await select_comparisons(context.session, context.workspace_id, listing)
    sales = [row for row in selection.rows if row.observation_kind != "active"]
    advertised = [row for row in selection.rows if row.observation_kind == "active"]

    def estimate(rows: list[PriceObservationRow]) -> MarketEstimateResponse:
        result = MarketValueEngine().estimate(
            [
                PriceObservation(
                    price=row.observed_price,
                    shipping_cost=row.shipping_cost,
                    observed_at=row.observed_at,
                    kind=row.observation_kind,
                    source_quality=float(row.source_quality),
                )
                for row in rows
            ]
        )
        return MarketEstimateResponse(**result.model_dump())

    identity = model_identity(listing.title)
    query = identity or listing.title
    return ResearchSummary(
        query=query,
        supported=bool(identity),
        sold_search_url="https://www.ebay.de/sch/i.html?"
        + urlencode(
            {
                "_nkw": query,
                "LH_Sold": "1",
                "LH_Complete": "1",
                "_sop": "13",
            }
        ),
        sales=estimate(sales),
        advertised=estimate(advertised),
        oldest_sale_at=min((row.observed_at for row in sales), default=None),
        newest_sale_at=max((row.observed_at for row in sales), default=None),
        manual_sale_count=sum(row.observation_kind == "manualSold" or row.platform == "manual" for row in sales),
    )


@router.post("/listings/{listing_id}/sold-research", status_code=201)
async def add_sale(listing_id: UUID, payload: SoldEvidence, context: Context) -> dict[str, str]:
    listing = await owned_listing(listing_id, context, lock=True)
    identity = model_identity(listing.title)
    if not identity or model_identity(payload.title) != identity:
        raise HTTPException(422, "Exaktes Einzelprodukt-Modell oder Variante stimmt nicht überein / nicht unterstützt")
    if not payload.actual_price_known:
        raise HTTPException(422, "Unbekannte Preisvorschläge dürfen nicht als Verkaufspreis erfasst werden")
    now = datetime.now(UTC)
    if not now - timedelta(days=90) <= payload.sold_at <= now:
        raise HTTPException(422, "Verkaufsdatum muss innerhalb der letzten 90 Tage liegen")
    if payload.currency != listing.currency or payload.condition != condition_group(
        listing.title + "\n" + listing.description
    ):
        raise HTTPException(422, "Währung oder Zustand stimmt nicht mit dem Zielangebot überein")
    try:
        parsed = urlsplit(payload.source_url)
    except ValueError as exc:
        raise HTTPException(422, "Ungültiger eBay-Link") from exc
    match = re.fullmatch(r"/itm/(?:[^/]+/)?(\d{9,15})/?", parsed.path)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in {"ebay.de", "www.ebay.de", "ebay.com", "www.ebay.com"}
        or parsed.username
        or parsed.password
        or parsed.netloc not in {parsed.hostname, f"{parsed.hostname}:443"}
        or not match
    ):
        raise HTTPException(422, "Bitte einen HTTPS-Link zum verkauften eBay-Artikel angeben")
    source = "https://ebay.de/itm/" + match[1]
    if re.search(r"/" + re.escape(match[1]) + r"(?:[/?]|$)", listing.url):
        raise HTTPException(422, "Das Zielangebot selbst ist kein unabhängiger Vergleich")
    rows = (
        await context.session.scalars(
            select(PriceObservationRow).where(
                PriceObservationRow.workspace_id == context.workspace_id,
                PriceObservationRow.listing_id == listing_id,
            )
        )
    ).all()
    row = next(
        (
            row
            for row in rows
            if row.metadata_json.get("sourceUrl") == source and row.metadata_json.get("researchVersion") == SOLD_VERSION
        ),
        None,
    )
    if row is None:
        row = PriceObservationRow(workspace_id=context.workspace_id, listing_id=listing_id)
        context.session.add(row)
    row.platform = "ebay"
    row.observed_price = payload.price
    row.shipping_cost = payload.shipping
    row.currency = payload.currency
    row.condition = payload.condition
    row.observation_kind = "manualSold"
    row.observed_at = payload.sold_at
    row.source_quality = Decimal("0.65")
    row.metadata_json = {
        "researchVersion": SOLD_VERSION,
        "identity": identity,
        "sourceUrl": source,
        "sourceTitle": payload.title,
        "priceKind": "sold",
        "verifiedSale": False,
        "actualPriceKnown": True,
        "shippingKnown": True,
        "capturedAt": now.isoformat(),
        "evidenceType": "userReviewed",
    }
    record_audit_event(
        context,
        "market.sale_reviewed",
        "listing",
        listing_id,
        {"sourceUrl": source, "verifiedSale": False, "price": str(payload.price)},
    )
    await context.session.flush()
    await evaluate_listing_record(context.session, context.workspace_id, listing_id, allow_notification=False)
    await context.session.commit()
    return {"id": str(row.id), "status": "saved_as_manual_evidence"}
