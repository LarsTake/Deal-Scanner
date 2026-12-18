import { JsonPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute } from '@angular/router';
import type { FeedbackCreate, ListingDetail, ListingImage, ResearchSummary } from '@deal-scanner/contracts';

import { ApiService } from './api.service';

@Component({
  standalone: true,
  imports: [
    JsonPipe,
    MatButtonModule,
    MatCardModule,
    MatChipsModule,
    MatCheckboxModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    ReactiveFormsModule,
  ],
  template: `
    @if (loading()) { <mat-spinner diameter="36" /> }
    @if (error()) { <div class="notice error">{{ error() }}</div> }
    @if (listing(); as item) {
      <header class="page-header">
        <div>
          <p class="eyebrow">{{ item.platform }} · {{ item.categoryProfile }}</p>
          <h1>{{ item.title }}</h1>
          <p>{{ item.location ?? 'Ort nicht angegeben' }} · Version {{ item.version }}</p>
        </div>
        <a mat-flat-button [href]="item.url" (click)="openExternal($event, item.url)" target="_blank" rel="noopener noreferrer">Original öffnen</a>
      </header>
      <section class="metric-grid">
        <mat-card><span>Preis</span><strong>{{ item.price }} {{ item.currency }}</strong><small>+ {{ item.shippingCost }} Versand</small></mat-card>
        <mat-card><span>Deal</span><strong class="deal">{{ item.dealScore ?? '–' }}</strong><small>ohne Risikoverrechnung</small></mat-card>
        <mat-card><span>Risiko</span><strong class="risk">{{ item.riskScore ?? '–' }}</strong><small>evidenzbasiert</small></mat-card>
        <mat-card><span>Analyse</span><strong>{{ item.analysisStatus }}</strong><small>{{ item.status }}</small></mat-card>
      </section>
      <mat-card class="form-card">
        <h2>Beschreibung</h2>
        <p class="description">{{ item.description || 'Keine Beschreibung vorhanden.' }}</p>
        @if (item.seller; as seller) {
          <h3>Verkäufer</h3>
          <p>{{ seller.displayName ?? seller.externalId }} · {{ seller.location ?? 'Ort unbekannt' }}</p>
          <small>{{ seller.accountAgeText ?? 'Accountalter unbekannt' }} · {{ seller.ratingText ?? 'Keine sichtbare Bewertung' }} · {{ seller.reviewCount ?? '–' }} Bewertungen</small>
        } @else {
          <p><small>Keine Verkäuferdaten verfügbar – dies erhöht den Risiko-Score nicht automatisch.</small></p>
        }
        <div class="row actions">
          <button mat-stroked-button (click)="toggleFavorite(item)">{{ item.isFavorite ? 'Favorit entfernen' : 'Als Favorit speichern' }}</button>
          <button mat-stroked-button (click)="toggleHidden(item)">{{ item.isHidden ? 'Wieder einblenden' : 'Ausblenden' }}</button>
          <button mat-stroked-button (click)="reanalyze()">KI-Tiefenanalyse anfordern</button>
          <button mat-flat-button (click)="evaluate()">Neu bewerten</button>
        </div>
      </mat-card>
      <section class="section-head"><div><p class="eyebrow">Beobachtungen</p><h2>Preisverlauf und Auffälligkeiten</h2></div></section>
      <p><small>Sachliche Hinweise, getrennt vom Risiko-Score. Keine zusätzlichen Push-Meldungen.</small></p>
      <div class="listing-grid">
        @for (finding of item.findings; track finding.id) {
          <mat-card class="listing-card">
            <h3>{{ finding.title }}</h3><p>{{ finding.description }}</p>
            <small>{{ finding.observedAt }} · {{ finding.source }}</small>
            <details><summary>Belege und Grenzwerte</summary><pre>{{ finding.evidence | json }}</pre></details>
          </mat-card>
        } @empty { <div class="empty">Keine entsprechenden Beobachtungen vorhanden. Das bestätigt weder Sicherheit noch Vollständigkeit.</div> }
      </div>
      <section class="section-head"><div><p class="eyebrow">Struktur</p><h2>Erkannte Produkte und Attribute</h2></div></section>
      <div class="listing-grid">
        @for (product of item.products; track product.id) {
          <mat-card class="listing-card">
            <div class="row"><mat-chip>{{ product.productType }}</mat-chip><span>{{ product.detectionSource }}</span></div>
            <h3>{{ product.manufacturer ?? '' }} {{ product.model }} {{ product.variant ?? '' }}</h3>
            <p>{{ product.evidence }}</p>
            <small>Menge {{ product.quantity }} · Konfidenz {{ product.confidence }}</small>
            @for (attribute of product.attributes; track attribute.id) {
              <p><b>{{ attribute.attributeKey }}:</b> {{ attribute.value }} {{ attribute.unit ?? '' }}</p>
            }
          </mat-card>
        } @empty { <div class="empty">Noch keine Produkte erkannt.</div> }
      </div>
      <mat-card class="form-card">
        <h2>Produkterkennung korrigieren</h2>
        <form [formGroup]="correctionForm" (ngSubmit)="submitCorrection(item)">
          <div class="form-row">
            <mat-form-field><mat-label>Produkttyp</mat-label><input matInput formControlName="productType" /></mat-form-field>
            <mat-form-field><mat-label>Hersteller</mat-label><input matInput formControlName="manufacturer" /></mat-form-field>
          </div>
          <div class="form-row">
            <mat-form-field><mat-label>Exaktes Modell</mat-label><input matInput formControlName="model" /></mat-form-field>
            <mat-form-field><mat-label>Variante</mat-label><input matInput formControlName="variant" /></mat-form-field>
          </div>
          <div class="form-row">
            <mat-form-field><mat-label>Attribut</mat-label><input matInput formControlName="attributeKey" /></mat-form-field>
            <mat-form-field><mat-label>Wert</mat-label><input matInput formControlName="attributeValue" /></mat-form-field>
          </div>
          <mat-form-field><mat-label>Begründung / Evidenz</mat-label><textarea matInput formControlName="evidence"></textarea></mat-form-field>
          <button mat-flat-button type="submit" [disabled]="correctionForm.invalid || savingCorrection()">Korrektur speichern</button>
        </form>
      </mat-card>
      <section class="section-head"><div><p class="eyebrow">Medien</p><h2>Bilder und OCR</h2></div></section>
      <div class="listing-grid">
        @for (image of images(); track image.id) {
          <mat-card class="listing-card">
            @if (imageUrls()[image.id]; as url) { <img class="listing-image" [src]="url" [alt]="item.title" /> }
            <div class="row"><mat-chip>{{ image.analysisStatus }}</mat-chip><span>{{ image.width }} × {{ image.height }}</span></div>
            <small>SHA-256 {{ image.sha256Hash.slice(0, 12) }}… · pHash {{ image.perceptualHash }}</small>
          </mat-card>
        } @empty { <div class="empty">Keine Bilder importiert.</div> }
      </div>
      <section class="section-head"><div><p class="eyebrow">Nachvollziehbarkeit</p><h2>Risikosignale</h2></div></section>
      <div class="listing-grid">
        @for (signal of item.riskSignals; track signal.type + signal.evidence) {
          <mat-card class="listing-card">
            <div class="row"><mat-chip>{{ signal.positive ? 'positiv' : 'Warnung' }}</mat-chip><b>{{ signal.severity }}</b></div>
            <h3>{{ signal.type }}</h3>
            <p>{{ signal.evidence }}</p>
            <small>{{ signal.source }} · Konfidenz {{ signal.confidence }}</small>
          </mat-card>
        } @empty { <div class="empty">Keine Risikosignale erkannt.</div> }
      </div>
      <section class="section-head"><div><p class="eyebrow">Bewertung</p><h2>Marktwert- und Analysehistorie</h2></div></section>
      @if (research(); as research) {
        <mat-card class="form-card">
          <h2>Verkaufspreise recherchieren</h2>
          <p>Verkaufspreise und laufende Angebote bleiben getrennt. Mindestens drei verwertbare Verkäufe haben Vorrang bei der Bewertung.</p>
          <div class="row actions">
            <a mat-stroked-button [href]="research.soldSearchUrl" (click)="openExternal($event, research.soldSearchUrl)" target="_blank" rel="noopener noreferrer">eBay: verkaufte Artikel</a>
            <a mat-stroked-button [href]="research.productResearchUrl" (click)="openExternal($event, research.productResearchUrl)" target="_blank" rel="noopener noreferrer">eBay Product Research</a>
          </div>
          <p><small>Automatische Verkaufsdaten sind nicht verbunden: eBay benötigt dafür eine separate Freigabe. Product Research erfordert deine eBay-Anmeldung. Kein automatisches Scraping oder Übernehmen deines eBay-Passworts.</small></p>
          <div class="metric-grid">
            <mat-card><span>Verkäufe · inklusive Versand</span><strong>{{ research.sales.median ?? 'Zu wenige Belege' }} {{ item.currency }}</strong><small>Spanne {{ research.sales.minimum ?? '–' }} – {{ research.sales.maximum ?? '–' }} · {{ research.sales.observationCount }} verwertbar · Qualität {{ research.sales.dataQualityScore }}</small></mat-card>
            <mat-card><span>Laufende Angebotspreise</span><strong>{{ research.advertised.median ?? 'Zu wenige Belege' }} {{ item.currency }}</strong><small>Spanne {{ research.advertised.minimum ?? '–' }} – {{ research.advertised.maximum ?? '–' }} · {{ research.advertised.observationCount }} verwertbar · keine Verkaufserlöse</small></mat-card>
          </div>
          <p><small>Verkaufsbelege: {{ research.oldestSaleAt ?? '–' }} bis {{ research.newestSaleAt ?? '–' }} · {{ research.manualSaleCount }} manuell, nicht API-verifiziert.</small></p>
          @if (research.supported) {
            <details><summary>Geprüften Verkauf als Vergleich erfassen</summary>
              <p>Nur das exakte Einzelprodukt, gleicher Zustand und bekannte Versandkosten. Bei „Preisvorschlag angenommen“ nur den tatsächlichen Verkaufspreis aus Product Research eintragen, nicht den alten Angebotspreis. Belege maximal 90 Tage alt.</p>
              <form [formGroup]="saleForm" (ngSubmit)="saveSale()">
                <mat-form-field><mat-label>Link zum verkauften eBay-Artikel</mat-label><input matInput formControlName="sourceUrl" /></mat-form-field>
                <mat-form-field><mat-label>Exakter Titel des Vergleichsartikels</mat-label><input matInput formControlName="title" /></mat-form-field>
                <div class="form-row">
                  <mat-form-field><mat-label>Tatsächlicher Verkaufspreis ({{ item.currency }})</mat-label><input matInput type="number" min="0.01" step="0.01" formControlName="price" /></mat-form-field>
                  <mat-form-field><mat-label>Versandkosten (0 = nachweislich kostenlos)</mat-label><input matInput type="number" min="0" step="0.01" formControlName="shipping" /></mat-form-field>
                </div>
                <div class="form-row">
                  <mat-form-field><mat-label>Verkaufsdatum / Uhrzeit</mat-label><input matInput type="datetime-local" formControlName="soldAt" /></mat-form-field>
                  <mat-form-field><mat-label>Zustand</mat-label><mat-select formControlName="condition"><mat-option value="new">Neu</mat-option><mat-option value="used">Gebraucht</mat-option><mat-option value="damaged">Defekt</mat-option><mat-option value="unknown">Unbekannt</mat-option></mat-select></mat-form-field>
                </div>
                <mat-checkbox formControlName="actualPriceKnown">Tatsächlicher Verkaufspreis geprüft; kein unbekannter Preisvorschlag</mat-checkbox>
                <button mat-flat-button type="submit" [disabled]="saleForm.invalid || savingSale()">Verkaufsbeleg speichern und neu bewerten</button>
              </form>
            </details>
          } @else { <p>Automatische Modellprüfung für dieses Angebot noch nicht unterstützt. Die eBay-Recherche lässt sich trotzdem öffnen.</p> }
          @if (saleMessage()) { <p class="notice">{{ saleMessage() }}</p> }
        </mat-card>
      } @else { <p class="notice">Verkaufspreis-Recherche nicht verfügbar. Bei älterem Server bitte API und Weboberfläche aktualisieren.</p> }
      <div class="listing-grid">
        @for (observation of item.comparisonObservations; track observation.id) {
          <mat-card class="listing-card">
            <div class="row"><mat-chip>{{ observation.observationKind }}</mat-chip><span>{{ observation.platform }}</span></div>
            <h3>{{ observation.observedPrice }} {{ observation.currency }}</h3>
            <p>+ {{ observation.shippingCost }} Versand · {{ observation.condition ?? 'Zustand unbekannt' }}</p>
            <small>{{ observation.region ?? 'Region unbekannt' }} · {{ observation.observedAt }}</small>
            @if (comparisonUrl(observation.metadata); as source) {
              <p>{{ observation.metadata?.['sourceTitle'] }}</p>
              <a mat-stroked-button [href]="source" (click)="openExternal($event, source)" target="_blank" rel="noopener noreferrer">Vergleichsangebot öffnen</a>
              <small>{{ observation.observationKind === 'active' ? 'Angebotspreis · kein bestätigter Verkauf' : 'Verkaufsbeleg · manuelle Angaben nicht API-verifiziert' }}</small>
            }
          </mat-card>
        } @empty { <div class="empty">Keine passenden Vergleichsangebote vorhanden.</div> }
      </div>
      <div class="listing-grid">
        @for (evaluation of item.evaluations; track evaluation.id) {
          <mat-card class="listing-card">
            <div class="row"><mat-chip>{{ evaluation.calculationVersion }}</mat-chip><span>Datenqualität {{ evaluation.dataQualityScore }}</span></div>
            <h3>{{ evaluation.marketValueMedian ?? 'Keine belastbare Schätzung' }} {{ item.currency }}</h3>
            <p>Spanne {{ evaluation.marketValueMinimum ?? '–' }} bis {{ evaluation.marketValueMaximum ?? '–' }} · Marge {{ evaluation.estimatedMargin ?? '–' }}</p>
            <small>Deal {{ evaluation.dealScore ?? '–' }} · Risiko {{ evaluation.riskScore }}</small>
            <details><summary>Vergleichsgrundlage und Ausschlussgründe</summary>
              <pre>{{ evaluation.explanation['market'] | json }}</pre>
            </details>
          </mat-card>
        } @empty { <div class="empty">Noch keine Bewertungshistorie.</div> }
      </div>
      <div class="listing-grid">
        @for (analysis of item.analysisResults; track analysis.id) {
          <mat-card class="listing-card">
            <div class="row"><mat-chip>{{ analysis.analysisType }}</mat-chip><span>{{ analysis.modelName }} {{ analysis.modelVersion }}</span></div>
            <p>Prompt {{ analysis.promptVersion }} · Schema {{ analysis.resultSchemaVersion }}</p>
            @if (analysis.result['contradictions']) { <p><b>Widersprüche:</b> {{ analysis.result['contradictions'] | json }}</p> }
            @if (analysis.result['missingInformation']) { <p><b>Fehlende Angaben:</b> {{ analysis.result['missingInformation'] | json }}</p> }
            <details><summary>Strukturiertes Ergebnis</summary><pre>{{ analysis.result | json }}</pre></details>
          </mat-card>
        } @empty { <div class="empty">Noch keine Modell- oder Nutzeranalyse.</div> }
      </div>
      <section class="section-head"><div><p class="eyebrow">Revision</p><h2>Rohdaten und Feedback</h2></div></section>
      @for (snapshot of item.snapshots; track snapshot.id) {
        <mat-card class="form-card">
          <details><summary>{{ snapshot.providerVersion }} · {{ snapshot.fetchedAt }}</summary><pre>{{ snapshot.rawData | json }}</pre></details>
        </mat-card>
      }
      @for (entry of item.feedback; track entry.id) {
        <mat-card class="form-card"><b>{{ entry.feedbackType }}</b><span> · Basisversion {{ entry.baseListingVersion }}</span><p>{{ entry.note ?? '' }}</p></mat-card>
      }
    }
  `,
  styles: `.description { white-space: pre-wrap; line-height: 1.65; } .listing-image { width: 100%; aspect-ratio: 16 / 10; object-fit: contain; border-radius: 10px; background: var(--surface-2); margin-bottom: 14px; } pre { overflow: auto; max-height: 24rem; white-space: pre-wrap; }`,
})
export class ListingDetailPage implements OnInit, OnDestroy {
  async openExternal(event: Event, address: string): Promise<void> {
    if (!('__TAURI_INTERNALS__' in window)) return;
    event.preventDefault();
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_external_link', { address });
    } catch { this.error.set('Der Angebotslink konnte nicht im Browser geöffnet werden.'); }
  }
  comparisonUrl(metadata?: Record<string, unknown>): string | null {
    const value = metadata?.['sourceUrl'];
    return typeof value === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*(?:ebay\.de|ebay\.com|kleinanzeigen\.de)\//i.test(value)
      ? value : null;
  }
  private readonly api = inject(ApiService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  readonly listing = signal<ListingDetail | null>(null);
  readonly images = signal<ListingImage[]>([]);
  readonly imageUrls = signal<Record<string, string>>({});
  readonly loading = signal(false);
  readonly error = signal('');
  readonly savingCorrection = signal(false);
  readonly research = signal<ResearchSummary | null>(null);
  readonly savingSale = signal(false);
  readonly saleMessage = signal('');
  readonly saleForm = new FormGroup({
    sourceUrl: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    title: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    price: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    shipping: new FormControl<number | null>(null, [Validators.required, Validators.min(0)]),
    soldAt: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    condition: new FormControl('unknown', { nonNullable: true }),
    actualPriceKnown: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
  });
  readonly correctionForm = new FormGroup({
    productType: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    manufacturer: new FormControl('', { nonNullable: true }),
    model: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    variant: new FormControl('', { nonNullable: true }),
    attributeKey: new FormControl('', { nonNullable: true }),
    attributeValue: new FormControl('', { nonNullable: true }),
    evidence: new FormControl('Manuell am Angebot geprüft', { nonNullable: true, validators: [Validators.required] }),
  });

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  ngOnDestroy(): void {
    for (const url of Object.values(this.imageUrls())) URL.revokeObjectURL(url);
  }

  async evaluate(): Promise<void> {
    await this.run(() => this.api.evaluateListing(this.id));
  }

  async reanalyze(): Promise<void> {
    await this.run(() => this.api.reanalyzeListing(this.id));
  }

  async saveSale(): Promise<void> {
    if (this.saleForm.invalid || this.savingSale()) return;
    this.savingSale.set(true); this.error.set(''); this.saleMessage.set('');
    try {
      const value = this.saleForm.getRawValue();
      await this.api.addSoldEvidence(this.id, {
        ...value, price: String(value.price), shipping: String(value.shipping),
        soldAt: new Date(value.soldAt).toISOString(), currency: this.listing()?.currency ?? 'EUR',
      });
      this.saleForm.reset({ condition: 'unknown', actualPriceKnown: false });
      this.saleMessage.set('Als manueller Verkaufsbeleg gespeichert; Bewertung aktualisiert.');
      await this.reload();
    } catch (error) { this.error.set(error instanceof Error ? error.message : 'Verkaufsbeleg konnte nicht gespeichert werden'); }
    finally { this.savingSale.set(false); }
  }

  async toggleFavorite(item: ListingDetail): Promise<void> {
    await this.feedback(item, item.isFavorite ? 'unfavorite' : 'favorite');
  }

  async toggleHidden(item: ListingDetail): Promise<void> {
    await this.feedback(item, item.isHidden ? 'unhide' : 'hide');
  }

  async submitCorrection(item: ListingDetail): Promise<void> {
    if (this.correctionForm.invalid) return;
    const value = this.correctionForm.getRawValue();
    this.savingCorrection.set(true);
    try {
      const payload: FeedbackCreate = {
        feedbackType: 'correctedComponents',
        baseListingVersion: item.version,
        correctedProducts: [
          {
            productType: value.productType,
            manufacturer: value.manufacturer || null,
            model: value.model,
            variant: value.variant || null,
            quantity: 1,
            evidence: value.evidence,
          },
        ],
        correctedAttributes:
          value.attributeKey && value.attributeValue
            ? [{ productIndex: 0, key: value.attributeKey, value: value.attributeValue, unit: null }]
            : null,
      };
      await this.api.createFeedback(item.id, payload);
      this.correctionForm.patchValue({ model: '', variant: '', attributeKey: '', attributeValue: '' });
      await this.reload();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Korrektur konnte nicht gespeichert werden');
    } finally {
      this.savingCorrection.set(false);
    }
  }

  private async feedback(item: ListingDetail, feedbackType: FeedbackCreate['feedbackType']): Promise<void> {
    await this.run(() =>
      this.api.createFeedback(item.id, { feedbackType, baseListingVersion: item.version }),
    );
  }

  private async run(operation: () => Promise<unknown>): Promise<void> {
    this.error.set('');
    try {
      await operation();
      await this.reload();
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Aktion fehlgeschlagen');
    }
  }

  private async reload(): Promise<void> {
    this.loading.set(true);
    try {
      const [listing, images] = await Promise.all([
        this.api.listing(this.id),
        this.api.listingImages(this.id),
      ]);
      this.listing.set(listing);
      this.images.set(images);
      try { this.research.set(await this.api.soldResearch(this.id)); }
      catch { this.research.set(null); }
      for (const url of Object.values(this.imageUrls())) URL.revokeObjectURL(url);
      const imageUrls: Record<string, string> = {};
      await Promise.all(
        images.map(async (image) => {
          try {
            imageUrls[image.id] = await this.api.imageObjectUrl(image.id);
          } catch {
            // Metadata remains visible when the binary is temporarily unavailable.
          }
        }),
      );
      this.imageUrls.set(imageUrls);
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Angebot konnte nicht geladen werden');
    } finally {
      this.loading.set(false);
    }
  }
}
