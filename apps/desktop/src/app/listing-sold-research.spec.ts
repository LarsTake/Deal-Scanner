import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ListingDetail } from '@deal-scanner/contracts';
import { ApiService } from './api.service';
import { ListingDetailPage } from './listing-detail.page';

let page: ListingDetailPage;
const addSoldEvidence = vi.fn();
beforeEach(() => {
  addSoldEvidence.mockReset();
  TestBed.configureTestingModule({ providers: [
    { provide: ActivatedRoute, useValue: { snapshot: { paramMap: new Map([['id', 'target']]) } } },
    { provide: ApiService, useValue: { addSoldEvidence } },
  ] });
  page = TestBed.runInInjectionContext(() => new ListingDetailPage());
  page.listing.set({ currency: 'EUR' } as ListingDetail);
});

it('requires explicit price verification and known shipping before saving', async () => {
  page.saleForm.patchValue({ sourceUrl: 'https://www.ebay.de/itm/123456789001', title: 'Test',
    price: 100, soldAt: '2026-10-17T12:00', condition: 'used' });
  await page.saveSale();
  expect(addSoldEvidence).not.toHaveBeenCalled();
  page.saleForm.patchValue({ shipping: 0 });
  await page.saveSale();
  expect(addSoldEvidence).not.toHaveBeenCalled();
});

it('sends the reviewed price with timezone and reports a rejected source', async () => {
  addSoldEvidence.mockRejectedValue(new Error('Modell stimmt nicht überein'));
  page.saleForm.patchValue({ sourceUrl: 'https://www.ebay.de/itm/123456789001', title: 'Test',
    price: 100, shipping: 5, soldAt: '2026-10-17T12:00', condition: 'used', actualPriceKnown: true });
  await page.saveSale();
  expect(addSoldEvidence).toHaveBeenCalledWith('target', expect.objectContaining({
    price: '100', shipping: '5', actualPriceKnown: true, currency: 'EUR',
    soldAt: new Date('2026-10-17T12:00').toISOString(),
  }));
  expect(page.error()).toContain('Modell');
  expect(page.savingSale()).toBe(false);
});
