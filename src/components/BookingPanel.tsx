import { useEffect, useState } from 'react';
import type {
  AmsterdamDstChoice,
  BookingDraft,
  CalculatedRouteOption,
  GeoAddress,
  PaymentMethod,
  RouteChoiceKind,
  RouteSet,
  StopPoint,
} from '../types';
import {
  calculateFare,
  centsToEuroInput,
  formatEuroCents,
  parseEuroInputToCents,
  passengerVehicleIssue,
  selectTariffSchedule,
  type FareBreakdown,
  type VehicleCategory,
} from '../lib/tariffs';
import {
  PAYMENT_METHOD_LABELS,
  buildIcsFile,
  finalizeCalendarEvent,
  formatDistanceNl,
  formatDurationNl,
  inspectAmsterdamWallTime,
  parsePassengerCount,
} from '../lib/calendar';
import { openExternalUrl, saveIcsExport } from '../lib/external';
import { MAX_INTERMEDIATE_STOPS } from '../lib/storage';
import {
  createEmptyStop,
  moveStop,
  removeStopAt,
  reverseLeg,
  updateStopAt,
} from '../lib/waypoints';
import AddressInput from './AddressInput';
import { validPhone } from '../lib/calendar';
import { customSchedule, type Rates } from '../lib/preferences';
import Maximum from './Maximum';

interface BookingPanelProps {
  rates: Rates | null;
  pickup: GeoAddress | null;
  pickupQuery: string;
  destination: GeoAddress | null;
  destinationQuery: string;
  stops: StopPoint[];
  category: VehicleCategory;
  outboundRoute: CalculatedRouteOption | null;
  outboundFare: FareBreakdown | null;
  outboundStale: boolean;
  outboundLoading: boolean;
  initialIndicativeAtOpenCents: number | null;
  booking: BookingDraft;
  returnRouteSet: RouteSet | null;
  returnRouteLoading: boolean;
  returnRouteError: string | null;
  returnRouteStale: boolean;
  onUpdateBooking: (patch: Partial<BookingDraft>) => void;
  onRecalculateOutbound: () => void;
  onRecalculateReturn: () => void;
  onOpenOutboundEditor: () => void;
}

export default function BookingPanel({
  rates,
  pickup,
  pickupQuery,
  destination,
  destinationQuery,
  stops,
  category,
  outboundRoute,
  outboundFare,
  outboundStale,
  outboundLoading,
  initialIndicativeAtOpenCents,
  booking,
  returnRouteSet,
  returnRouteLoading,
  returnRouteError,
  returnRouteStale,
  onUpdateBooking,
  onRecalculateOutbound,
  onRecalculateReturn,
  onOpenOutboundEditor,
}: BookingPanelProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);

  const returnSelectedOption =
    !returnRouteStale && returnRouteSet
      ? (returnRouteSet.options.find((o) => o.kind === booking.returnSelectedKind) ??
          returnRouteSet.options[0] ??
          null)
      : null;

  const returnOfficial = selectTariffSchedule(booking.returnDate);
  const returnSchedule = rates ? customSchedule(rates) : returnOfficial;
  const returnPassengerIssue =
    parsePassengerCount(booking.passengerCountInput) === null
      ? null
      : passengerVehicleIssue(category, parsePassengerCount(booking.passengerCountInput)!);
  const returnFare: FareBreakdown | null =
    returnSelectedOption && returnSchedule && !returnPassengerIssue
      ? calculateFare({
          distanceMeters: returnSelectedOption.distanceMeters,
          durationSeconds: returnSelectedOption.durationSeconds,
          category,
          schedule: returnSchedule,
        })
      : null;

  const validOutboundFare = !outboundStale ? outboundFare : null;
  const validOutboundRoute = !outboundStale ? outboundRoute : null;

  const combinedIndicativeCents: number | null =
    validOutboundFare === null
      ? null
      : booking.tripType === 'return'
        ? returnFare
          ? validOutboundFare.totalCents + returnFare.totalCents
          : null
        : validOutboundFare.totalCents;

  // Keep untouched agreedPriceInput aligned with current scope (single vs return total vs per_ride)
  useEffect(() => {
    if (booking.agreedPriceTouched) return;
    const targetCents =
      booking.tripType === 'return' && booking.agreedPriceScope === 'total'
        ? combinedIndicativeCents
        : validOutboundFare?.totalCents ?? null;
    if (targetCents === null) return;
    const formatted = centsToEuroInput(targetCents);
    if (booking.agreedPriceInput !== formatted) {
      onUpdateBooking({ agreedPriceInput: formatted });
    }
  }, [
    booking.agreedPriceTouched,
    booking.tripType,
    booking.agreedPriceScope,
    booking.agreedPriceInput,
    combinedIndicativeCents,
    validOutboundFare,
    onUpdateBooking,
  ]);

  const indicationChangedSinceTouch =
    booking.agreedPriceTouched &&
    initialIndicativeAtOpenCents !== null &&
    combinedIndicativeCents !== null &&
    initialIndicativeAtOpenCents !== combinedIndicativeCents;

  const parsedAgreedCents = parseEuroInputToCents(booking.agreedPriceInput);
  const parsedPassengerCount = parsePassengerCount(booking.passengerCountInput);
  const passengerCategoryMismatch =
    parsedPassengerCount !== null &&
    ((category === 'car' && parsedPassengerCount > 4) ||
      (category === 'van' && parsedPassengerCount > 8));

  const validateAndPrepareEvents = () => {
    setFormError(null);
    setCalendarNotice(null);

    if (!pickup || !destination) {
      setFormError('Kies eerst een geldig ophaal- en bestemmingsadres.');
      return null;
    }
    if (outboundStale || !validOutboundRoute) {
      setFormError('Bereken eerst de actuele heenroute via "Herbereken heenrit".');
      return null;
    }
    if (passengerCategoryMismatch) {
      setFormError(passengerVehicleIssue(category, parsedPassengerCount ?? 0) ?? 'Voertuig en aantal personen passen niet bij elkaar.');
      return null;
    }
    if (!validPhone(booking.phone)) {
      setFormError('Vul een geldig telefoonnummer in of laat het veld leeg.');
      return null;
    }
    if (!booking.firstName.trim() || !booking.lastName.trim()) {
      setFormError('Vul zowel de voornaam als de achternaam van de klant in.');
      return null;
    }
    if (parsedPassengerCount === null) {
      setFormError('Vul een geldig aantal personen in (geheel getal, bijv. 2).');
      return null;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(booking.outboundDate)) {
      setFormError('Kies een geldige ritdatum.');
      return null;
    }
    if (!/^\d{2}:\d{2}$/.test(booking.outboundTime)) {
      setFormError('Kies een geldige ophaaltijd.');
      return null;
    }
    if (parsedAgreedCents === null) {
      setFormError('Voer een geldig afgesproken ritbedrag in euro’s in (bijv. 48,50).');
      return null;
    }

    const activeOutboundStops = stops
      .map((s) => s.address)
      .filter((a): a is GeoAddress => a !== null);

    try {
      const outboundPrepared = finalizeCalendarEvent({
        firstName: booking.firstName,
        lastName: booking.lastName,
        phone: booking.phone,
        custom: Boolean(rates),
        passengerCount: parsedPassengerCount,
        paymentMethod: booking.paymentMethod,
        pickup,
        destination,
        stops: activeOutboundStops,
        category,
        dateIso: booking.outboundDate,
        timeHm: booking.outboundTime,
        durationSeconds: validOutboundRoute.durationSeconds,
        distanceMeters: validOutboundRoute.distanceMeters,
        indicativeCents: validOutboundFare?.totalCents ?? null,
        agreedCents: parsedAgreedCents,
        agreedPriceScope: booking.agreedPriceScope,
        tripType: booking.tripType,
        leg: 'outbound',
        routeSummary: `${validOutboundRoute.label} (${validOutboundRoute.summary})`,
      }, {
        eventId: booking.outboundEventId,
        sequence: booking.outboundSequence,
        dstChoice: booking.outboundDstChoice,
      }, booking.outboundExportFingerprint);
      const outboundEvent = outboundPrepared.event;
      onUpdateBooking({
        outboundSequence: outboundPrepared.sequence,
        outboundExportFingerprint: outboundPrepared.fingerprint,
      });

      if (booking.tripType === 'single') {
        return { outboundEvent, returnEvent: null };
      }

      if (!booking.returnPickup || !booking.returnDestination) {
        setFormError('Kies een geldig ophaal- en bestemmingsadres voor de retourrit.');
        return null;
      }
      if (!returnSelectedOption || returnRouteStale) {
        setFormError('Bereken eerst de retourroute voordat je de afspraak opent.');
        return null;
      }

      const activeReturnStops = booking.returnStops
        .map((s) => s.address)
        .filter((a): a is GeoAddress => a !== null);

      const returnPrepared = finalizeCalendarEvent({
        firstName: booking.firstName,
        lastName: booking.lastName,
        phone: booking.phone,
        custom: Boolean(rates),
        passengerCount: parsedPassengerCount,
        paymentMethod: booking.paymentMethod,
        pickup: booking.returnPickup,
        destination: booking.returnDestination,
        stops: activeReturnStops,
        category,
        dateIso: booking.returnDate,
        timeHm: booking.returnTime,
        durationSeconds: returnSelectedOption.durationSeconds,
        distanceMeters: returnSelectedOption.distanceMeters,
        indicativeCents: returnFare?.totalCents ?? null,
        agreedCents: parsedAgreedCents,
        agreedPriceScope: booking.agreedPriceScope,
        tripType: 'return',
        leg: 'return',
        routeSummary: `${returnSelectedOption.label} (${returnSelectedOption.summary})`,
      }, {
        eventId: booking.returnEventId,
        sequence: booking.returnSequence,
        dstChoice: booking.returnDstChoice,
      }, booking.returnExportFingerprint);
      const returnEvent = returnPrepared.event;
      onUpdateBooking({
        returnSequence: returnPrepared.sequence,
        returnExportFingerprint: returnPrepared.fingerprint,
      });

      return { outboundEvent, returnEvent };
    } catch (err) {
      setFormError((err as Error)?.message || 'Controleer de ingevulde ritgegevens.');
      return null;
    }
  };

  const handleOpenGoogleCalendar = async (leg: 'outbound' | 'return') => {
    const prepared = validateAndPrepareEvents();
    if (!prepared) return;
    const target = leg === 'return' ? prepared.returnEvent : prepared.outboundEvent;
    if (!target) return;

    try {
      await openExternalUrl(target.googleCalendarUrl);
      setCalendarNotice(
        leg === 'return'
          ? 'Retourrit geopend in Google Agenda. De gegevens zijn al aan Google doorgegeven; de afspraak staat pas vast nadat je die daar bevestigt.'
          : booking.tripType === 'return'
            ? 'Heenrit geopend in Google Agenda. De gegevens zijn al aan Google doorgegeven. Bevestig daar en open daarna ook de retourafspraak.'
            : 'Afspraak geopend in Google Agenda. De gegevens zijn al aan Google doorgegeven; de afspraak staat pas vast nadat je die daar bevestigt.',
      );
    } catch (err) {
      setFormError((err as Error)?.message || 'Kon Google Agenda niet openen.');
    }
  };

  const handleExportIcs = async () => {
    const prepared = validateAndPrepareEvents();
    if (!prepared) return;
    const list = prepared.returnEvent
      ? [prepared.outboundEvent, prepared.returnEvent]
      : [prepared.outboundEvent];
    try {
      const ics = buildIcsFile(list);
      const savedPath = await saveIcsExport(ics);
      setCalendarNotice(
        savedPath
          ? `Agenda-bestand (.ics) opgeslagen in ${savedPath}. Importeer en bewaar het in je agenda-app.`
          : 'Agenda-bestand (.ics) gedownload. Open het bestand om de rit(ten) in je agenda op te slaan.',
      );
    } catch (err) {
      setFormError((err as Error)?.message || 'Kon .ics-bestand niet opslaan.');
    }
  };

  const handleTripTypeSwitch = (nextType: 'single' | 'return') => {
    if (nextType === 'return' && !booking.returnCustomized && !booking.returnPickup) {
      const rev = reverseLeg(pickup, pickupQuery, destination, destinationQuery, stops);
      onUpdateBooking({
        tripType: 'return',
        ...rev,
      });
      return;
    }
    onUpdateBooking({ tripType: nextType });
  };

  const resetReturnToReverse = () => {
    const rev = reverseLeg(pickup, pickupQuery, destination, destinationQuery, stops);
    onUpdateBooking({
      ...rev,
      returnCustomized: false,
    });
  };

  const needsOutboundRecalc = outboundStale || !validOutboundRoute;
  const missingSchedule = !rates && (!selectTariffSchedule(booking.outboundDate) ||
    (booking.tripType === 'return' && !returnOfficial));

  return (
    <section className="booking-panel" aria-label="Afspraak voorbereiden">
      <div className="booking-header">
        <div>
          <h2 className="section-title">Afspraak voorbereiden</h2>
          <p className="booking-flow-steps" aria-hidden="true">
            <span>Klant</span>
            <span className="flow-sep">→</span>
            <span>Ritgegevens</span>
            <span className="flow-sep">→</span>
            <span>Agenda</span>
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-compact"
          onClick={onOpenOutboundEditor}
        >
          Heenadres wijzigen ↑
        </button>
      </div>

      {needsOutboundRecalc && (
        <div className="inline-banner is-warning" role="status">
          <span>
            {outboundStale
              ? 'De adressen of tussenstops van de heenrit zijn aangepast. Herbereken de route om de actuele afstand en indicatie bij te werken (klantgegevens blijven behouden).'
              : 'Dit opgeslagen concept bevat nog geen actieve routeberekening in deze sessie. Bereken de heenrit om afstand en prijsindicatie te laden.'}
          </span>
          <button
            type="button"
            className="btn-primary btn-compact"
            disabled={outboundLoading}
            onClick={onRecalculateOutbound}
          >
            {outboundLoading ? 'Berekenen…' : 'Herbereken heenrit'}
          </button>
        </div>
      )}

      {/* 1. Klant */}
      <div className="booking-block">
        <h3 className="block-heading">Klant</h3>
        <div className="two-col-grid">
          <div className="form-field">
            <label className="field-label" htmlFor="customer-first-name">
              Voornaam klant
            </label>
            <input
              id="customer-first-name"
              type="text"
              className="text-input"
              value={booking.firstName}
              onChange={(e) => onUpdateBooking({ firstName: e.target.value })}
              placeholder="Bijv. Sanne"
              autoComplete="off"
            />
          </div>
          <div className="form-field">
            <label className="field-label" htmlFor="customer-last-name">
              Achternaam klant
            </label>
            <input
              id="customer-last-name"
              type="text"
              className="text-input"
              value={booking.lastName}
              onChange={(e) => onUpdateBooking({ lastName: e.target.value })}
              placeholder="Bijv. de Vries"
              autoComplete="off"
            />
          </div>
          <div className="form-field customer-phone">
            <label className="field-label" htmlFor="customer-phone">Telefoonnummer klant (optioneel)</label>
            <input id="customer-phone" className="text-input" type="tel" inputMode="tel"
              autoComplete="off" maxLength={40} placeholder="Bijv. +31 6 12345678"
              value={booking.phone} onChange={e => onUpdateBooking({ phone: e.target.value })}/>
          </div>
        </div>
      </div>

      {/* 2. Ritgegevens */}
      <div className="booking-block">
        <div className="block-heading-row">
          <h3 className="block-heading">Ritgegevens &amp; prijsafspraak</h3>
          <div className="segmented-control" role="group" aria-label="Enkele rit of retour">
            <button
              type="button"
              className={`seg-btn ${booking.tripType === 'single' ? 'is-active' : ''}`}
              aria-pressed={booking.tripType === 'single'}
              onClick={() => handleTripTypeSwitch('single')}
            >
              Enkele rit
            </button>
            <button
              type="button"
              className={`seg-btn ${booking.tripType === 'return' ? 'is-active' : ''}`}
              aria-pressed={booking.tripType === 'return'}
              onClick={() => handleTripTypeSwitch('return')}
            >
              Retour
            </button>
          </div>
        </div>

        <div className="two-col-grid">
          <div className="form-field">
            <label className="field-label" htmlFor="outbound-date">
              Ritdatum (heenrit)
            </label>
            <input
              id="outbound-date"
              type="date"
              className="text-input"
              value={booking.outboundDate}
              onChange={(e) => onUpdateBooking({ outboundDate: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="field-label" htmlFor="outbound-time">
              Ophaaltijd (Europe/Amsterdam)
            </label>
            <input
              id="outbound-time"
              type="time"
              className="text-input"
              value={booking.outboundTime}
              onChange={(e) => onUpdateBooking({ outboundTime: e.target.value, outboundDstChoice: '' })}
            />
            <DstChoice
              group="outbound"
              dateIso={booking.outboundDate}
              timeHm={booking.outboundTime}
              choice={booking.outboundDstChoice}
              onChange={(outboundDstChoice) => onUpdateBooking({ outboundDstChoice })}
            />
          </div>
        </div>

        <div className="price-comparison-box">
          <div className="price-ref-col">
            <span className="price-ref-label">
              {rates ? 'Indicatie eigen tarieven' : 'Indicatie maximumtarief'}{' '}
              {booking.tripType === 'return' ? '(heen + terug)' : '(heenrit)'}
            </span>
            <strong className="price-ref-value">
              {combinedIndicativeCents !== null
                ? formatEuroCents(combinedIndicativeCents)
                : missingSchedule
                  ? 'Geen gepubliceerd maximumtarief voor deze datum.'
                  : 'Herberekening vereist'}
            </strong>
            <span className="price-ref-meta">
              {validOutboundRoute
                ? `Heen: ${formatDistanceNl(validOutboundRoute.distanceMeters)} · ${formatDurationNl(validOutboundRoute.durationSeconds)}` +
                  (validOutboundFare ? ` (${formatEuroCents(validOutboundFare.totalCents)})` : '')
                : 'Heenroute nog niet actueel berekend'}
              {booking.tripType === 'return'
                ? returnSelectedOption
                  ? ` · Terug: ${formatDistanceNl(returnSelectedOption.distanceMeters)} · ${formatDurationNl(returnSelectedOption.durationSeconds)}` +
                    (returnFare ? ` (${formatEuroCents(returnFare.totalCents)})` : '')
                  : ' · Terugroute moet nog (opnieuw) worden berekend'
                : ''}
            </span>
            {indicationChangedSinceTouch && (
              <span className="indication-changed-note" role="status">
                Let op: de prijsindicatie is gewijzigd. Je ingevoerde afgesproken
                bedrag is niet automatisch overschreven.
              </span>
            )}
          </div>

          <div className="agreed-price-col">
            <label className="field-label" htmlFor="agreed-price-input">
              Werkelijk afgesproken ritbedrag (€)
            </label>
            <div className="euro-input-wrap">
              <span className="euro-prefix" aria-hidden="true">
                €
              </span>
              <input
                id="agreed-price-input"
                type="text"
                inputMode="decimal"
                className="text-input euro-input"
                value={booking.agreedPriceInput}
                onChange={(e) =>
                  onUpdateBooking({
                    agreedPriceInput: e.target.value,
                    agreedPriceTouched: true,
                  })
                }
                placeholder="48,50"
              />
            </div>

            {booking.tripType === 'return' && (
              <div
                className="scope-selector"
                role="group"
                aria-label="Geldt afgesproken prijs per rit of totaal"
              >
                <button
                  type="button"
                  className={`chip-btn ${booking.agreedPriceScope === 'total' ? 'is-active' : ''}`}
                  aria-pressed={booking.agreedPriceScope === 'total'}
                  onClick={() => onUpdateBooking({ agreedPriceScope: 'total' })}
                >
                  Totaal retour
                </button>
                <button
                  type="button"
                  className={`chip-btn ${booking.agreedPriceScope === 'per_ride' ? 'is-active' : ''}`}
                  aria-pressed={booking.agreedPriceScope === 'per_ride'}
                  onClick={() => onUpdateBooking({ agreedPriceScope: 'per_ride' })}
                >
                  Prijs per rit
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2b. Retourrit configuratie */}
      {booking.tripType === 'return' && (
        <div className="booking-block return-block">
          <div className="block-heading-row">
            <h3 className="block-heading">Retourrit (afzonderlijke routeberekening)</h3>
            <button
              type="button"
              className="btn-ghost btn-compact"
              onClick={resetReturnToReverse}
            >
              Omgekeerde heenrit overnemen
            </button>
          </div>

          <div className="two-col-grid">
            <div className="form-field">
              <label className="field-label" htmlFor="return-date">
                Datum retourrit
              </label>
              <input
                id="return-date"
                type="date"
                className="text-input"
                value={booking.returnDate}
                onChange={(e) => onUpdateBooking({ returnDate: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label className="field-label" htmlFor="return-time">
                Ophaaltijd retourrit
              </label>
              <input
                id="return-time"
                type="time"
                className="text-input"
                value={booking.returnTime}
                onChange={(e) => onUpdateBooking({ returnTime: e.target.value, returnDstChoice: '' })}
              />
              <DstChoice
                group="return"
                dateIso={booking.returnDate}
                timeHm={booking.returnTime}
                choice={booking.returnDstChoice}
                onChange={(returnDstChoice) => onUpdateBooking({ returnDstChoice })}
              />
            </div>
          </div>

          <div className="return-addresses">
            <AddressInput
              label="Ophaaladres retour"
              placeholder="Straat, huisnummer, postcode of plaats"
              markerText="A"
              markerKind="pickup"
              query={booking.returnPickupQuery}
              selected={booking.returnPickup}
              onQueryChange={(q) =>
                onUpdateBooking({
                  returnPickupQuery: q,
                  returnPickup: null,
                  returnCustomized: true,
                })
              }
              onSelect={(addr) =>
                onUpdateBooking({
                  returnPickup: addr,
                  returnPickupQuery: addr.label,
                  returnCustomized: true,
                })
              }
              onClear={() =>
                onUpdateBooking({
                  returnPickupQuery: '',
                  returnPickup: null,
                  returnCustomized: true,
                })
              }
            />

            {booking.returnStops.map((stop, idx) => (
              <div key={stop.id} className="stop-row">
                <div className="stop-input-col">
                  <AddressInput
                    label={`Tussenstop retour ${idx + 1}`}
                    placeholder="Adres tussenstop retour"
                    markerText={String(idx + 1)}
                    markerKind="stop"
                    query={stop.query}
                    selected={stop.address}
                    onQueryChange={(q) =>
                      onUpdateBooking({
                        returnStops: updateStopAt(booking.returnStops, idx, {
                          query: q,
                          address: null,
                        }),
                        returnCustomized: true,
                      })
                    }
                    onSelect={(addr) =>
                      onUpdateBooking({
                        returnStops: updateStopAt(booking.returnStops, idx, {
                          query: addr.label,
                          address: addr,
                        }),
                        returnCustomized: true,
                      })
                    }
                    onClear={() =>
                      onUpdateBooking({
                        returnStops: updateStopAt(booking.returnStops, idx, {
                          query: '',
                          address: null,
                        }),
                        returnCustomized: true,
                      })
                    }
                  />
                </div>
                <div className="stop-actions" aria-label={`Acties retourstop ${idx + 1}`}>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === 0}
                    onClick={() =>
                      onUpdateBooking({
                        returnStops: moveStop(booking.returnStops, idx, -1),
                        returnCustomized: true,
                      })
                    }
                    aria-label={`Retourstop ${idx + 1} omhoog`}
                    title="Omhoog"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === booking.returnStops.length - 1}
                    onClick={() =>
                      onUpdateBooking({
                        returnStops: moveStop(booking.returnStops, idx, 1),
                        returnCustomized: true,
                      })
                    }
                    aria-label={`Retourstop ${idx + 1} omlaag`}
                    title="Omlaag"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-btn is-danger"
                    onClick={() =>
                      onUpdateBooking({
                        returnStops: removeStopAt(booking.returnStops, idx),
                        returnCustomized: true,
                      })
                    }
                    aria-label={`Retourstop ${idx + 1} verwijderen`}
                    title="Verwijderen"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}

            {booking.returnStops.length < MAX_INTERMEDIATE_STOPS && (
              <div className="stops-toolbar">
                <button
                  type="button"
                  className="btn-ghost btn-compact"
                  onClick={() =>
                    onUpdateBooking({
                      returnStops: [...booking.returnStops, createEmptyStop()],
                      returnCustomized: true,
                    })
                  }
                >
                  + Tussenstop retour toevoegen
                </button>
              </div>
            )}

            <AddressInput
              label="Bestemmingsadres retour"
              placeholder="Straat, huisnummer, postcode of plaats"
              markerText="B"
              markerKind="destination"
              query={booking.returnDestinationQuery}
              selected={booking.returnDestination}
              onQueryChange={(q) =>
                onUpdateBooking({
                  returnDestinationQuery: q,
                  returnDestination: null,
                  returnCustomized: true,
                })
              }
              onSelect={(addr) =>
                onUpdateBooking({
                  returnDestination: addr,
                  returnDestinationQuery: addr.label,
                  returnCustomized: true,
                })
              }
              onClear={() =>
                onUpdateBooking({
                  returnDestinationQuery: '',
                  returnDestination: null,
                  returnCustomized: true,
                })
              }
            />
          </div>

          <div className="return-calc-bar">
            {returnRouteStale && (
              <div className="inline-banner is-warning" role="status">
                Retourroute is gewijzigd — klik op <strong>Bereken retourroute</strong> om
                de retourafstand en prijsindicatie bij te werken.
              </div>
            )}

            <button
              type="button"
              className="btn-secondary"
              disabled={returnRouteLoading}
              onClick={onRecalculateReturn}
            >
              {returnRouteLoading
                ? 'Retourroute berekenen…'
                : returnRouteSet && !returnRouteStale
                  ? 'Retourroute opnieuw berekenen'
                  : 'Bereken retourroute'}
            </button>

            {returnRouteError && (
              <p className="field-error" role="alert">
                {returnRouteError}
              </p>
            )}

            {returnRouteSet && !returnRouteStale && returnSelectedOption && returnFare && (
              <div className="return-summary-strip">
                {returnRouteSet.options.length > 1 && (
                  <div className="route-pills" role="radiogroup" aria-label="Retourroute kiezen">
                    {returnRouteSet.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={returnSelectedOption.id === opt.id}
                        className={`route-pill ${returnSelectedOption.id === opt.id ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdateBooking({ returnSelectedKind: opt.kind as RouteChoiceKind })
                        }
                      >
                        <span>{opt.label}</span>
                        <small>
                          {formatDistanceNl(opt.distanceMeters)} ·{' '}
                          {formatDurationNl(opt.durationSeconds)}
                        </small>
                      </button>
                    ))}
                  </div>
                )}
                <div className="return-metrics">
                  <span>
                    Retourafstand: <strong>{formatDistanceNl(returnSelectedOption.distanceMeters)}</strong>
                  </span>
                  <span>
                    Rijtijd: <strong>{formatDurationNl(returnSelectedOption.durationSeconds)}</strong>
                  </span>
                  <span>
                    {rates ? 'Indicatie eigen tarieven retour' : 'Indicatie maximumtarief retour'}:{' '}
                    <strong>{formatEuroCents(returnFare.totalCents)}</strong>
                  </span>
                </div>
                <Maximum fare={returnFare} official={returnOfficial}/>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Agenda */}
      <div className="booking-block agenda-block">
        <h3 className="block-heading">Agenda</h3>

        <div className="two-col-grid agenda-fields-grid">
          <div className="form-field">
            <label className="field-label" htmlFor="passenger-count-input">
              Aantal personen dat meegaat
            </label>
            <input
              id="passenger-count-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              className="text-input passenger-count-input"
              value={booking.passengerCountInput}
              onChange={(e) =>
                onUpdateBooking({
                  passengerCountInput: e.target.value.replace(/[^\d]/g, '').slice(0, 2),
                })
              }
              placeholder={category === 'van' ? 'Bijv. 6' : 'Bijv. 2'}
              autoComplete="off"
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="payment-method-select">
              Betaalt via
            </label>
            <div className="select-wrap">
              <select
                id="payment-method-select"
                className="text-input select-input"
                value={booking.paymentMethod}
                onChange={(e) =>
                  onUpdateBooking({
                    paymentMethod: e.target.value as PaymentMethod,
                  })
                }
              >
                {(
                  Object.entries(PAYMENT_METHOD_LABELS) as Array<[PaymentMethod, string]>
                ).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <span className="select-chevron" aria-hidden="true">
                ▾
              </span>
            </div>
          </div>
        </div>

        {passengerCategoryMismatch && (
          <p className="passenger-mismatch-note" role="status">
            Let op: {parsedPassengerCount} personen overschrijdt de geselecteerde
            voertuigcategorie (
            {category === 'car' ? '1–4 personen auto' : '5–8 personen taxibus'}).
          </p>
        )}

        <p className="agenda-disclaimer">
          Bij het openen van Google Agenda worden de afspraakgegevens, inclusief een ingevuld
          telefoonnummer, direct aan Google doorgegeven, ook als je de afspraak niet opslaat.
          Gebruik ICS-export als je de gegevens lokaal wilt houden.
        </p>

        {formError && (
          <div className="inline-banner is-error" role="alert">
            {formError}
          </div>
        )}

        {calendarNotice && (
          <div className="inline-banner is-success" role="status">
            {calendarNotice}
          </div>
        )}

        <div className="agenda-actions">
          {booking.tripType === 'single' ? (
            <button
              type="button"
              className="btn-primary btn-large"
              onClick={() => void handleOpenGoogleCalendar('outbound')}
            >
              Toevoegen aan Google Agenda
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleOpenGoogleCalendar('outbound')}
              >
                Heenrit in Google Agenda
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleOpenGoogleCalendar('return')}
              >
                Retourrit in Google Agenda
              </button>
            </>
          )}

          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleExportIcs()}
          >
            Download .ics-bestand
          </button>
        </div>
      </div>
    </section>
  );
}

function DstChoice({
  group,
  dateIso,
  timeHm,
  choice,
  onChange,
}: {
  group: string;
  dateIso: string;
  timeHm: string;
  choice: AmsterdamDstChoice | '';
  onChange: (choice: AmsterdamDstChoice) => void;
}) {
  const inspected = inspectAmsterdamWallTime(dateIso, timeHm);
  if (inspected.kind !== 'ambiguous') return null;
  return (
    <fieldset className="dst-choice">
      <legend className="field-label">Dit tijdstip bestaat tweemaal</legend>
      <label className="dst-option">
        <input
          type="radio"
          name={`dst-${group}`}
          checked={choice === 'cest'}
          onChange={() => onChange('cest')}
        />
        {inspected.cestLabel}
      </label>
      <label className="dst-option">
        <input
          type="radio"
          name={`dst-${group}`}
          checked={choice === 'cet'}
          onChange={() => onChange('cet')}
        />
        {inspected.cetLabel}
      </label>
    </fieldset>
  );
}
