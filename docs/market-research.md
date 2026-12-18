# Automatische Recherche von Angebotspreisen

Der Scheduler recherchiert nach jedem erfolgreichen Importzyklus bis zu drei
Angebote. `DEAL_SCANNER_MARKET_RESEARCH_ENABLED=false` schaltet die Recherche aus.
Es werden nur aktivierte Quellen genutzt: eBay mit Production-Zugangsdaten und
Kleinanzeigen bei eingeschalteter Websuche. Keine generische Suchmaschine und
keine vom Sprachmodell erfundenen Preise werden als Marktdaten gespeichert.

Die erste Version unterstützt vollständige Icy-Dock-MB-Modellnummern und
RTX/GTX/RX-Modelle mit expliziter Speicherkapazität. Varianten und Zustände müssen
übereinstimmen. Zubehör, Suchanzeigen, Mehrfachmengen und Bundles werden konservativ
ausgeschlossen. Unklare Produkte und Komplett-PCs bleiben ohne automatische
Einzelpreisbewertung. Das ist keine vollständige Produktidentitätslösung.

Pro Ziel werden maximal 20 Ergebnisse je Quelle gelesen, ohne den Preiskorridor
des ursprünglichen Suchauftrags zu übernehmen. Pro Quelle gilt ein Zeitlimit
von 45 Sekunden. Erfolgreiche Recherchen (auch ohne Treffer) werden sechs Stunden
lang nicht wiederholt. Fehlgeschlagene Quellen werden im Scheduler-Protokoll
sichtbar; sie verhindern nicht Archivierung und Benachrichtigungsversand.
Das Auswahlfenster umfasst die 500 zuletzt gesehenen, sichtbaren Angebote.

Die API prüft Modell, Zustand, Währung, positive Preise und erlaubte HTTPS-Quellen
erneut. Das eigene Angebot und doppelte URLs zählen nicht als Vergleiche.
Ergebnisse werden idempotent als `active` gespeichert, mit Quell-URL, Titel und
serverseitigem Abrufzeitpunkt. Nach dem Speichern erfolgt die Neuberechnung.
Nach 14 Tagen gelten recherchierte Preise nicht mehr als aktuell. Ein zeitgleich
laufender Scheduler wird zusätzlich durch die bestehende PostgreSQL-Sperre
begrenzt; der API-Schreibzugriff sperrt das betroffene Angebot während des Imports.

Mindestens drei geeignete Vergleiche nach Ausreißerfilter sind erforderlich.
Aktive Angebote erhalten geringeres Gewicht als bestätigte Verkäufe. Unbekannte
Versandkosten werden als nicht eingerechnet ausgewiesen. Es handelt sich um eine
Schätzung aus verlangten Preisen, nicht um nachgewiesene Verkaufserlöse.
In den Angebotsdetails sind die verwendeten Quellen einzeln verlinkt.

Deployment: API, Scheduler und Weboberfläche aktualisieren. Keine neue SQL-Migration
notwendig; bestehende Preisbeobachtungen und Audit-Ereignisse werden verwendet.
Ein Desktop-App-Update allein aktiviert die serverseitige Recherche nicht.

## Verkaufspreise (separat von Angebotspreisen)

In den Angebotsdetails gibt es eine eBay-Suche mit `LH_Sold=1` und
`LH_Complete=1` sowie einen Link zu eBay Product Research. Die Recherche öffnet
sich im Browser. Die App übernimmt weder eBay-Passwörter noch Login-Cookies.
Es wird kein automatisches Scraping verkaufter Artikel eingerichtet.
Die bestehende Browse-API liefert weiterhin nur aktive Angebote. Eine automatische
Verkaufsdatenanbindung ist **nicht verbunden** und benötigt einen separat
freigegebenen Zugang; normale Production-Schlüssel aktivieren sie nicht.

Über „Geprüften Verkauf als Vergleich erfassen“ kann ein Nutzer den tatsächlichen
Verkaufspreis, bekannte Versandkosten, exakten Titel, Zustand, Datum und einen
eBay-Artikel-Link erfassen. Unbekannte angenommene Preisvorschläge dürfen nicht als
Verkaufspreis verwendet werden. Die API prüft erneut die unterstützte Modellidentität,
Variante, Zustand, Währung, positive Preise, HTTPS-eBay-Artikel-URLs und ein
Verkaufsdatum innerhalb der letzten 90 Tage (mit Zeitzone). Bundles und derzeit
nicht unterstützte Modelle bleiben ausgeschlossen. Für sie ist nur der Recherchelink
verfügbar, keine automatische Freigabe von Preisbelegen.

Die Daten werden als `manualSold`, `sold-manual-v1`, `verifiedSale=false` und
`evidenceType=userReviewed` gespeichert. Das ist Nutzerevidenz, **keine unabhängige
Bestätigung eines tatsächlichen Verkaufs oder einer Zahlung durch eBay**. Wiederholte
Erfassung derselben Artikel-ID aktualisiert den Beleg. Versand ist separat zu
erfassen, 0 bedeutet geprüft kostenlosen Versand. Belegerfassung löst eine
Neubewertung aus, aber keine Push-Benachrichtigung.

`GET /api/v1/listings/{id}/sold-research` liefert zwei getrennte Schätzungen mit
Median, Quartilspanne, verwertbarer Anzahl, Qualitätswert und Verkaufszeitraum.
`POST` auf dieselbe Route erfasst einen geprüften manuellen Verkaufsbeleg.
Ab drei Verkäufen **nach Ausreißerfilter** verwendet die Hauptbewertung nur
Verkäufe. Reichen diese nicht aus, werden ausschließlich aktive Angebotspreise
verwendet und ausdrücklich so gekennzeichnet. Zwei Verkäufe plus ein aktives
Angebot reichen also nicht als drei Vergleichsverkäufe. Quellenqualität beeinflusst
nun auch den Qualitätswert, nicht nur das Preisgewicht. Artikel-IDs werden bei
überlappenden aktiven und verkauften eBay-Belegen nur einmal gezählt.

Berechnungsversion: `market-v2-separated+comparability-v2`. Bestehende Bewertungen
bleiben als Historie erhalten; „Neu bewerten“ verwendet die neue Logik.
Deployment benötigt API und Web bzw. aktualisierte Desktop-App, keine SQL-Migration.
