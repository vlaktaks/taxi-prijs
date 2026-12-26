import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import type {
  AppDraftSession,
  BookingDraft,
  CalculatedRouteOption,
  GeoAddress,
  RouteSet,
} from './types';
import {
  OFFICIAL_SOURCE_URL,
  calculateFare,
  centsToEuroInput,
  formatEuroCents,
  passengerVehicleIssue,
  selectTariffSchedule,
  type VehicleCategory,
} from './lib/tariffs';
import { formatDistanceNl, formatDurationNl } from './lib/calendar';
import {
  MAX_INTERMEDIATE_STOPS,
  clearDraftSession,
  createInitialSession,
  hasSensitiveBookingData,
  hasUnsavedRideData,
  isDraftRetentionExceeded,
  loadDraftSession,
  saveDraftSession,
} from './lib/storage';
import {
  buildRouteSignature,
  createEmptyStop,
  moveStop,
  removeStopAt,
  reverseLeg,
  updateStopAt,
  validateWaypoints,
} from './lib/waypoints';
import { routingProvider } from './lib/providers';
import { openExternalUrl } from './lib/external';
import AddressInput from './components/AddressInput';
import BookingPanel from './components/BookingPanel';
import PullToRefresh from './components/PullToRefresh';
import Preferences from './components/Preferences';
import LocationButton from './components/LocationButton';
import InstallBanner from './components/InstallBanner';
import Maximum from './components/Maximum';
import { customSchedule, readRates, readTheme, themeKey } from './lib/preferences';

const RouteMap = lazy(() => import('./components/RouteMap'));
const emptyRoutes: CalculatedRouteOption[] = [];

const GITHUB_URL = 'https://github.com/vlaktaks/taxi-prijs';

export default function App() {
  const [panel, setPanel] = useState<'settings' | 'info' | null>(null);
  const [rates, setRates] = useState(readRates);
  const [theme, setTheme] = useState(readTheme);
  const [approximate, setApproximate] = useState<GeoAddress | null>(null);
  const themeLabel = theme === 'dark' ? 'Licht thema inschakelen' : 'Donker thema inschakelen';
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b0c0e' : '#f2f4f7');
  }, [theme]);
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem(themeKey, next); } catch { /* Session only. */ }
  }
  const [session, setSession] = useState<AppDraftSession>(() => loadDraftSession());
  const [routeSet, setRouteSet] = useState<RouteSet | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [returnRouteSet, setReturnRouteSet] = useState<RouteSet | null>(null);
  const [returnRouteLoading, setReturnRouteLoading] = useState(false);
  const [returnRouteError, setReturnRouteError] = useState<string | null>(null);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [initialIndicativeAtOpenCents, setInitialIndicativeAtOpenCents] = useState<
    number | null
  >(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const outboundAbortRef = useRef<AbortController | null>(null);
  const returnAbortRef = useRef<AbortController | null>(null);
  const outboundGenRef = useRef(0);
  const returnGenRef = useRef(0);
  const calculatorTopRef = useRef<HTMLElement | null>(null);
  const bookingWrapRef = useRef<HTMLDivElement | null>(null);

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
    saveDraftSession(session);
  }, [session]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const currentWaypointsCheck = useMemo(
    () => validateWaypoints(session.pickup, session.stops, session.destination),
    [session.pickup, session.stops, session.destination],
  );

  const currentOutboundSignature = useMemo(() => {
    if (!currentWaypointsCheck.ok) return null;
    return buildRouteSignature(currentWaypointsCheck.waypoints);
  }, [currentWaypointsCheck]);

  // Any change to pickup, stops, stop order or destination invalidates prior calculation
  const outboundStale =
    routeSet !== null && currentOutboundSignature !== routeSet.signature;

  const selectedRouteOption: CalculatedRouteOption | null = useMemo(() => {
    if (!routeSet) return null;
    return (
      routeSet.options.find((o) => o.kind === session.selectedRouteKind) ??
      routeSet.options[0] ??
      null
    );
  }, [routeSet, session.selectedRouteKind]);

  const activeRoute: CalculatedRouteOption | null = !outboundStale
    ? selectedRouteOption
    : null;

  // Use booking date when booking panel is open so 2026 vs 2027 official tariffs match ride date
  const official = useMemo(
    () =>
      selectTariffSchedule(
        session.booking.open ? session.booking.outboundDate : undefined,
      ),
    [session.booking.open, session.booking.outboundDate],
  );

  const effectiveSchedule = useMemo(() => rates ? customSchedule(rates) : official, [rates, official]);
  const passengerIssue = useMemo(() => {
    const count = Number(session.booking.passengerCountInput);
    if (!session.booking.passengerCountInput.trim()) return null;
    if (!Number.isInteger(count)) return 'Vul een geldig aantal personen in.';
    return passengerVehicleIssue(session.category, count);
  }, [session.booking.passengerCountInput, session.category]);

  const activeFare = useMemo(() => {
    if (!activeRoute || !effectiveSchedule || passengerIssue) return null;
    return calculateFare({
      distanceMeters: activeRoute.distanceMeters,
      durationSeconds: activeRoute.durationSeconds,
      category: session.category,
      schedule: effectiveSchedule,
    });
  }, [activeRoute, session.category, effectiveSchedule, passengerIssue]);

  const returnWaypointsCheck = useMemo(
    () =>
      validateWaypoints(
        session.booking.returnPickup,
        session.booking.returnStops,
        session.booking.returnDestination,
      ),
    [
      session.booking.returnPickup,
      session.booking.returnStops,
      session.booking.returnDestination,
    ],
  );

  const currentReturnSignature = useMemo(() => {
    if (!returnWaypointsCheck.ok) return null;
    return buildRouteSignature(returnWaypointsCheck.waypoints);
  }, [returnWaypointsCheck]);

  const returnRouteStale =
    returnRouteSet !== null && currentReturnSignature !== returnRouteSet.signature;

  const handleCalculateOutbound = useCallback(async () => {
    setRouteError(null);
    const check = validateWaypoints(session.pickup, session.stops, session.destination);
    if (!check.ok) {
      setRouteError(check.error);
      return;
    }

    if (!navigator.onLine) {
      setRouteError(
        'Geen internetverbinding — nieuwe routeberekeningen vereisen verbinding met de routeplanner.',
      );
      return;
    }

    outboundAbortRef.current?.abort();
    const controller = new AbortController();
    outboundAbortRef.current = controller;
    outboundGenRef.current += 1;
    const reqGen = outboundGenRef.current;
    setRouteLoading(true);

    try {
      const nextSet = await routingProvider.calculateRoutes(
        check.waypoints,
        controller.signal,
        { fresh: false },
      );
      if (controller.signal.aborted || reqGen !== outboundGenRef.current) return;
      setRouteSet(nextSet);
      setRouteLoading(false);

      setSession((prev) => {
        const chosenKind = nextSet.options.some((o) => o.kind === prev.selectedRouteKind)
          ? prev.selectedRouteKind
          : nextSet.options[0].kind;
        if (prev.booking.returnCustomized) {
          return { ...prev, selectedRouteKind: chosenKind };
        }
        const rev = reverseLeg(
          prev.pickup,
          prev.pickupQuery,
          prev.destination,
          prev.destinationQuery,
          prev.stops,
        );
        return {
          ...prev,
          selectedRouteKind: chosenKind,
          booking: {
            ...prev.booking,
            ...rev,
          },
        };
      });
    } catch (err) {
      if (reqGen !== outboundGenRef.current) return;
      setRouteLoading(false);
      if ((err as Error)?.name === 'AbortError') return;
      setRouteError((err as Error)?.message || 'Routeberekening mislukt.');
    }
  }, [session.pickup, session.stops, session.destination]);

  const handleCalculateReturn = useCallback(async () => {
    setReturnRouteError(null);
    const check = validateWaypoints(
      session.booking.returnPickup,
      session.booking.returnStops,
      session.booking.returnDestination,
    );
    if (!check.ok) {
      setReturnRouteError(check.error);
      return;
    }

    if (!navigator.onLine) {
      setReturnRouteError(
        'Geen internetverbinding — kan de retourroute nu niet berekenen.',
      );
      return;
    }

    returnAbortRef.current?.abort();
    const controller = new AbortController();
    returnAbortRef.current = controller;
    returnGenRef.current += 1;
    const reqGen = returnGenRef.current;
    setReturnRouteLoading(true);

    try {
      const nextSet = await routingProvider.calculateRoutes(
        check.waypoints,
        controller.signal,
        { fresh: false },
      );
      if (controller.signal.aborted || reqGen !== returnGenRef.current) return;
      setReturnRouteSet(nextSet);
      setReturnRouteLoading(false);
    } catch (err) {
      if (reqGen !== returnGenRef.current) return;
      setReturnRouteLoading(false);
      if ((err as Error)?.name === 'AbortError') return;
      setReturnRouteError((err as Error)?.message || 'Retourberekening mislukt.');
    }
  }, [
    session.booking.returnPickup,
    session.booking.returnStops,
    session.booking.returnDestination,
  ]);

  // Auto-calculate return route the first time return mode is turned on with valid waypoints
  useEffect(() => {
    if (
      session.booking.open &&
      session.booking.tripType === 'return' &&
      returnWaypointsCheck.ok &&
      !returnRouteSet &&
      !returnRouteLoading &&
      !returnRouteError
    ) {
      void handleCalculateReturn();
    }
  }, [
    session.booking.open,
    session.booking.tripType,
    returnWaypointsCheck.ok,
    returnRouteSet,
    returnRouteLoading,
    returnRouteError,
    handleCalculateReturn,
  ]);

  const swapPickupAndDestination = () => {
    setRouteError(null);
    setSession((prev) => ({
      ...prev,
      pickup: prev.destination,
      pickupQuery: prev.destinationQuery,
      destination: prev.pickup,
      destinationQuery: prev.pickupQuery,
    }));
  };

  const updateBooking = useCallback(
    (patch: Partial<BookingDraft>) => {
      if (patch.agreedPriceTouched && initialIndicativeAtOpenCents === null && activeFare) {
        setInitialIndicativeAtOpenCents(activeFare.totalCents);
      }
      setSession((prev) => ({
        ...prev,
        booking: {
          ...prev.booking,
          ...patch,
        },
      }));
    },
    [initialIndicativeAtOpenCents, activeFare],
  );

  const handleSelectMapRoute = useCallback((opt: CalculatedRouteOption) => {
    setSession((s) => ({ ...s, selectedRouteKind: opt.kind }));
  }, []);

  const openBookingPanel = () => {
    if (!activeFare) return;
    setInitialIndicativeAtOpenCents(activeFare.totalCents);
    setSession((prev) => {
      const rev = prev.booking.returnCustomized
        ? {}
        : reverseLeg(
            prev.pickup,
            prev.pickupQuery,
            prev.destination,
            prev.destinationQuery,
            prev.stops,
          );
      return {
        ...prev,
        booking: {
          ...prev.booking,
          ...rev,
          open: true,
          agreedPriceInput: prev.booking.agreedPriceTouched
            ? prev.booking.agreedPriceInput
            : centsToEuroInput(activeFare.totalCents),
        },
      };
    });
    window.setTimeout(() => {
      bookingWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleSoftRefresh = useCallback(async () => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    if (isDraftRetentionExceeded(sessionRef.current.createdAt, new Date())) {
      clearDraftSession();
      setApproximate(null);
      setSession(createInitialSession());
      setRouteSet(null);
      setReturnRouteSet(null);
      return;
    }
    const current = sessionRef.current;
    const check = validateWaypoints(current.pickup, current.stops, current.destination);
    if (!check.ok || !navigator.onLine) return;
    outboundAbortRef.current?.abort();
    const controller = new AbortController();
    outboundAbortRef.current = controller;
    outboundGenRef.current += 1;
    const reqGen = outboundGenRef.current;
    setRouteLoading(true);
    setRouteError(null);
    try {
      const nextSet = await routingProvider.calculateRoutes(check.waypoints, controller.signal, {
        fresh: true,
      });
      if (controller.signal.aborted || reqGen !== outboundGenRef.current) return;
      setRouteSet(nextSet);
      setRouteLoading(false);
      if (current.booking.tripType === 'return') {
        const returnCheck = validateWaypoints(
          current.booking.returnPickup,
          current.booking.returnStops,
          current.booking.returnDestination,
        );
        if (returnCheck.ok) {
          try {
            const returnSet = await routingProvider.calculateRoutes(returnCheck.waypoints, controller.signal, {
              fresh: true,
            });
            if (!controller.signal.aborted && reqGen === outboundGenRef.current) {
              setReturnRouteSet(returnSet);
              setReturnRouteError(null);
            }
          } catch (err) {
            if ((err as Error)?.name !== 'AbortError') {
              setReturnRouteError((err as Error)?.message || 'Retour vernieuwen mislukt.');
            }
          }
        }
      }
    } catch (err) {
      if (reqGen !== outboundGenRef.current) return;
      setRouteLoading(false);
      if ((err as Error)?.name === 'AbortError') return;
      setRouteError((err as Error)?.message || 'Route vernieuwen mislukt.');
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (!isDraftRetentionExceeded(sessionRef.current.createdAt, new Date())) return;
      clearDraftSession();
      setSession(createInitialSession());
      setRouteSet(null);
      setReturnRouteSet(null);
    };
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const requestNewRide = () => {
    if (hasSensitiveBookingData(session)) {
      setConfirmResetOpen(true);
      calculatorTopRef.current?.scrollIntoView({ block: 'start' });
      return;
    }
    performFullReset();
  };

  const performFullReset = () => {
    setApproximate(null);
    outboundGenRef.current += 1;
    returnGenRef.current += 1;
    outboundAbortRef.current?.abort();
    returnAbortRef.current?.abort();
    clearDraftSession();
    setRouteLoading(false);
    setReturnRouteLoading(false);
    setRouteSet(null);
    setRouteError(null);
    setReturnRouteSet(null);
    setReturnRouteError(null);
    setInitialIndicativeAtOpenCents(null);
    setConfirmResetOpen(false);
    setSession(createInitialSession());
  };

  const handleExternalLink = (url: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    void openExternalUrl(url).catch(() => {});
  };

  const activeStopAddresses = useMemo(
    () =>
      session.stops
        .map((s) => s.address)
        .filter((a): a is GeoAddress => a !== null),
    [session.stops],
  );

  const hasAnyDraftInput = Boolean(
    session.booking.open ||
    session.pickupQuery ||
      session.destinationQuery ||
      session.stops.length > 0 ||
      routeSet ||
      hasSensitiveBookingData(session),
  );

  return (
    <div className="app-shell">
      <PullToRefresh
        hasUnsavedData={hasUnsavedRideData(session)}
        onSoftRefresh={handleSoftRefresh}
      />
      <header className="app-topbar" ref={calculatorTopRef}>
        <div className="brand-mark">
          <span className="brand-beacon" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="22" height="22">
              <rect x="2" y="2" width="28" height="28" rx="7" fill="#f5c400" />
              <rect x="10" y="6" width="12" height="3.5" rx="1.5" fill="#0b0c0e" />
              <path
                d="M9 23 C9 16, 23 20, 23 13"
                fill="none"
                stroke="#0b0c0e"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle cx="9" cy="23" r="2.6" fill="#0b0c0e" />
              <circle cx="23" cy="13" r="2.6" fill="#0b0c0e" />
            </svg>
          </span>
          <h1 className="brand-title">Taxi Prijs</h1>
        </div>

        <div className="topbar-right">
          <button className="icon-button" title={themeLabel} aria-label={themeLabel} onClick={toggleTheme}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              {theme === 'dark' ? <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/> :
                <><circle cx="12" cy="12" r="4"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3"/></>}
            </svg>
          </button>
          <button className="icon-button" title="Instellingen" aria-label="Instellingen" onClick={() => setPanel('settings')}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="3.3"/><path d="M10 2h4l.7 2.7 2.1 1.2 2.7-.7 2 3.5-2 2v2.6l2 2-2 3.5-2.7-.7-2.1 1.2L14 22h-4l-.7-2.7-2.1-1.2-2.7.7-2-3.5 2-2v-2.6l-2-2 2-3.5 2.7.7 2.1-1.2Z"/>
            </svg>
          </button>
        </div>
      </header>
      {!isOnline && <span className="offline-pill" role="status">Offline modus</span>}
      <InstallBanner />
      {panel && <Preferences info={panel === 'info'} rates={rates} official={official?.rates}
        save={setRates} close={() => setPanel(null)} />}

      {confirmResetOpen && (
        <div className="reset-confirm-strip" role="alertdialog" aria-label="Nieuwe rit bevestigen">
          <p>
            Er staan ingevulde klant- of prijsgegevens in dit concept. Wil je het huidige
            concept wissen en een nieuwe rit starten?
          </p>
          <div className="reset-confirm-actions">
            <button type="button" className="btn-danger btn-compact" onClick={performFullReset}>
              Concept wissen &amp; nieuwe rit
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              onClick={() => setConfirmResetOpen(false)}
            >
              Behouden
            </button>
          </div>
        </div>
      )}

      <main className="workspace-grid">
        {/* Left / Primary column: One-page compact calculator */}
        <section className="calculator-card" aria-label="Ritprijs berekenen">
          <div className="address-stack">
            <div className="pickup-dest-head">
              <div className="pickup-col">
                <AddressInput
                  id="pickup-address"
                  label="Ophaaladres"
                  placeholder="Straat en huisnr., postcode of plaats"
                  markerText="A"
                  markerKind="pickup"
                  query={session.pickupQuery}
                  selected={session.pickup}
                  onQueryChange={(q) =>
                    setSession((s) => ({ ...s, pickupQuery: q, pickup: null }))
                  }
                  onSelect={(addr) =>
                    setSession((s) => ({
                      ...s,
                      pickup: addr,
                      pickupQuery: addr.label,
                    }))
                  }
                  onClear={() =>
                    setSession((s) => ({ ...s, pickupQuery: '', pickup: null }))
                  }
                />
              </div>

              <LocationButton key={JSON.stringify([session.booking.outboundEventId, session.pickupQuery, session.pickup?.id])}
                onAddress={address => {
                  setApproximate(address);
                  setSession(s => ({ ...s, pickup: address, pickupQuery: address.label }));
                }} />
              <button
                type="button"
                className="swap-btn"
                onClick={swapPickupAndDestination}
                aria-label="Wissel ophaal- en bestemmingsadres om"
                title="Wissel ophaal- en bestemmingsadres om"
              >
                ⇅
              </button>
              {approximate && session.pickup === approximate && <span role="status" className="location-note">Adres bij benadering via PDOK. Controleer het huisnummer.</span>}
            </div>

            {session.stops.length > 0 && (
              <div className="stops-list" aria-label="Tussenstops">
                {session.stops.map((stop, index) => (
                  <div key={stop.id} className="stop-row">
                    <div className="stop-input-col">
                      <AddressInput
                        label={`Tussenstop ${index + 1}`}
                        placeholder="Adres van tussenstop"
                        markerText={String(index + 1)}
                        markerKind="stop"
                        query={stop.query}
                        selected={stop.address}
                        onQueryChange={(q) =>
                          setSession((s) => ({
                            ...s,
                            stops: updateStopAt(s.stops, index, {
                              query: q,
                              address: null,
                            }),
                          }))
                        }
                        onSelect={(addr) =>
                          setSession((s) => ({
                            ...s,
                            stops: updateStopAt(s.stops, index, {
                              query: addr.label,
                              address: addr,
                            }),
                          }))
                        }
                        onClear={() =>
                          setSession((s) => ({
                            ...s,
                            stops: updateStopAt(s.stops, index, {
                              query: '',
                              address: null,
                            }),
                          }))
                        }
                      />
                    </div>
                    <div className="stop-actions" aria-label={`Acties tussenstop ${index + 1}`}>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === 0}
                        onClick={() =>
                          setSession((s) => ({
                            ...s,
                            stops: moveStop(s.stops, index, -1),
                          }))
                        }
                        aria-label={`Tussenstop ${index + 1} omhoog verplaatsen`}
                        title="Omhoog"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === session.stops.length - 1}
                        onClick={() =>
                          setSession((s) => ({
                            ...s,
                            stops: moveStop(s.stops, index, 1),
                          }))
                        }
                        aria-label={`Tussenstop ${index + 1} omlaag verplaatsen`}
                        title="Omlaag"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="icon-btn is-danger"
                        onClick={() =>
                          setSession((s) => ({
                            ...s,
                            stops: removeStopAt(s.stops, index),
                          }))
                        }
                        aria-label={`Tussenstop ${index + 1} verwijderen`}
                        title="Verwijderen"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <AddressInput
              id="destination-address"
              label="Bestemmingsadres"
              placeholder="Straat en huisnr., postcode of plaats"
              markerText="B"
              markerKind="destination"
              query={session.destinationQuery}
              selected={session.destination}
              onQueryChange={(q) =>
                setSession((s) => ({ ...s, destinationQuery: q, destination: null }))
              }
              onSelect={(addr) =>
                setSession((s) => ({
                  ...s,
                  destination: addr,
                  destinationQuery: addr.label,
                }))
              }
              onClear={() =>
                setSession((s) => ({ ...s, destinationQuery: '', destination: null }))
              }
            />

            {session.stops.length < MAX_INTERMEDIATE_STOPS && (
              <div className="stops-toolbar">
                <button
                  type="button"
                  className="btn-ghost btn-compact"
                  onClick={() =>
                    setSession((s) => ({
                      ...s,
                      stops: [...s.stops, createEmptyStop()],
                    }))
                  }
                >
                  + Tussenstop toevoegen
                </button>
              </div>
            )}
          </div>

          <fieldset className="vehicle-fieldset">
            <legend className="field-label">Voertuigcategorie</legend>
            <div className="vehicle-grid">
              {(
                [
                  {
                    id: 'car',
                    title: '1–4 personen',
                    sub: 'Personenauto',
                  },
                  {
                    id: 'van',
                    title: '5–8 personen',
                    sub: 'Taxibus',
                  },
                ] as const
              ).map((v) => {
                const selected = session.category === v.id;
                const rates = effectiveSchedule?.rates[v.id as VehicleCategory];
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`vehicle-card ${selected ? 'is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => setSession((s) => ({ ...s, category: v.id }))}
                  >
                    <span className="vehicle-card-top">
                      <span className="vehicle-title">{v.title}</span>
                      <span className="vehicle-sub">{v.sub}</span>
                    </span>
                    <span className="vehicle-rates-hint">
                      {rates
                        ? <>
                            <span>Start {formatEuroCents(rates.startCents)}</span>
                            <span>{formatEuroCents(rates.perKmCents)}/km</span>
                            <span>{formatEuroCents(rates.perMinuteCents)}/min</span>
                          </>
                        : 'Geen gepubliceerd maximumtarief voor deze datum.'}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {routeError && (
            <div className="inline-banner is-error" role="alert">
              {routeError}
            </div>
          )}


          {passengerIssue && (
            <div className="inline-banner is-warning" role="status">
              {passengerIssue} Er wordt geen indicatie getoond tot de combinatie klopt.
            </div>
          )}

          {routeSet?.alternativesIncomplete && !routeLoading && (
            <div className="inline-banner is-warning" role="status">
              Niet alle routealternatieven konden worden opgehaald. Beschikbare routes blijven
              bruikbaar. Bereken opnieuw om het te herproberen.
            </div>
          )}

          {outboundStale && !routeLoading && (
            <div className="inline-banner is-warning" role="status">
              Route gewijzigd — klik op <strong>Bereken ritprijs</strong> voor de nieuwe
              afstand en prijsindicatie.
            </div>
          )}

          <button
            type="button"
            className="btn-primary btn-calculate"
            disabled={routeLoading}
            onClick={() => void handleCalculateOutbound()}
          >
            {routeLoading ? 'Route en ritprijs berekenen…' : 'Bereken ritprijs'}
          </button>

          <p className="rate-note">{rates ? '* Gebaseerd op je zelf ingestelde tarieven.' :
            official ? '* Gebaseerd op de door de overheid vastgestelde maximumtarieven.' :
            'Geen gepubliceerd maximumtarief voor deze datum.'}</p>
          {/* Calculated Fare Result Readout */}
          {activeRoute && activeFare && !outboundStale && (
            <div className="fare-readout" aria-live="polite">
              <div className="fare-main-row">
                <div>
                  <span className="fare-eyebrow">
                    {rates ? 'Indicatie eigen tarieven' : `Indicatie maximumtarief (${activeFare.validFrom.slice(0, 4)})`}
                  </span>
                  <div className="fare-amount">{formatEuroCents(activeFare.totalCents)}</div>
                </div>
                <span className="fare-vehicle-tag">
                  {session.category === 'van' ? '5–8 pers. · Taxibus' : '1–4 pers. · Auto'}
                </span>
              </div>

              <Maximum fare={activeFare} official={official} />
              <div className="fare-metrics-row">
                <div className="metric-box">
                  <span className="metric-label">Afstand</span>
                  <strong className="metric-val">
                    {formatDistanceNl(activeFare.billedDistanceMeters)}
                  </strong>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Tijd in berekening</span>
                  <strong className="metric-val">
                    {formatDurationNl(activeFare.billedDurationSeconds)}
                  </strong>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Opbouw max.</span>
                  <strong className="metric-val metric-val-small">
                    {formatEuroCents(activeFare.startCents)} +{' '}
                    {formatEuroCents(activeFare.distanceCents)} +{' '}
                    {formatEuroCents(activeFare.timeCents)}
                  </strong>
                </div>
              </div>

              {/* Route Choice Selector */}
              {routeSet && !routeSet.singleRouteOnly && routeSet.options.length > 1 ? (
                <div className="route-choice-block">
                  <span className="field-label">Routekeuze</span>
                  <div className="route-pills" role="radiogroup" aria-label="Kies routevariant">
                    {routeSet.options.map((opt) => {
                      const optFare = calculateFare({
                        distanceMeters: opt.distanceMeters,
                        durationSeconds: opt.durationSeconds,
                        category: session.category,
                        schedule: effectiveSchedule!,
                      });
                      const isCurrent = activeRoute.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={isCurrent}
                          className={`route-pill ${isCurrent ? 'is-active' : ''}`}
                          onClick={() =>
                            setSession((s) => ({ ...s, selectedRouteKind: opt.kind }))
                          }
                        >
                          <span className="route-pill-title">{opt.label}</span>
                          <span className="route-pill-stats">
                            {formatDistanceNl(opt.distanceMeters)} ·{' '}
                            {formatDurationNl(opt.durationSeconds)} ·{' '}
                            <strong>{formatEuroCents(optFare.totalCents)}</strong>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="single-route-note">
                  Eén geldige autoroute beschikbaar voor dit traject.
                </p>
              )}

              <p className="tariff-nuance">
                Schatting op basis van {rates ? 'je eigen tarieven' : <>de{' '}
                <a
                  href={OFFICIAL_SOURCE_URL}
                  onClick={handleExternalLink(OFFICIAL_SOURCE_URL)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  door de overheid vastgestelde maximumtarieven (Rijksoverheid)
                </a></>}; geen bindende offerte. Verkeer kan de rijtijd beïnvloeden en een vooraf
                afgesproken ritprijs kan afwijken.
              </p>
            </div>
          )}
          {hasAnyDraftInput && <div className="make-booking-cta">
            <button className="btn-ghost btn-compact" onClick={requestNewRide}>Nieuwe rit</button>
            {activeRoute && activeFare && !outboundStale && !session.booking.open &&
              <button className="btn-primary btn-make-booking" onClick={openBookingPanel}>Maak afspraak</button>}
          </div>}
        </section>

        <div className="map-and-booking-col">
          <section aria-label="Routekaart">
            <Suspense
              fallback={
                <div className="map-skeleton" role="status">
                  Kaartweergave laden…
                </div>
              }
            >
              <RouteMap
                pickup={session.pickup}
                stops={activeStopAddresses}
                destination={session.destination}
                routes={!outboundStale && routeSet ? routeSet.options : emptyRoutes}
                selectedRouteId={activeRoute?.id ?? null}
                onSelectRoute={handleSelectMapRoute}
              />
            </Suspense>
          </section>

          {/* Integrated inline booking panel stays mounted across route edits & draft reloads */}
          {session.booking.open && (
            <div ref={bookingWrapRef} className="booking-section-wrap">
              <BookingPanel
                rates={rates}
                pickup={session.pickup}
                pickupQuery={session.pickupQuery}
                destination={session.destination}
                destinationQuery={session.destinationQuery}
                stops={session.stops}
                category={session.category}
                outboundRoute={selectedRouteOption}
                outboundFare={activeFare}
                outboundStale={outboundStale}
                outboundLoading={routeLoading}
                initialIndicativeAtOpenCents={initialIndicativeAtOpenCents}
                booking={session.booking}
                returnRouteSet={returnRouteSet}
                returnRouteLoading={returnRouteLoading}
                returnRouteError={returnRouteError}
                returnRouteStale={returnRouteStale}
                onUpdateBooking={updateBooking}
                onRecalculateOutbound={() => void handleCalculateOutbound()}
                onRecalculateReturn={() => void handleCalculateReturn()}
                onOpenOutboundEditor={() => {
                  calculatorTopRef.current?.scrollIntoView({ behavior: 'smooth' });
                  document.getElementById('pickup-address')?.focus();
                }}
              />
            </div>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <span>Taxi Prijs</span>
        <span aria-hidden="true">·</span>
        <span className="footer-version">v{__APP_VERSION__}</span>
        <span aria-hidden="true">·</span>
        <a
          href={GITHUB_URL}
          onClick={handleExternalLink(GITHUB_URL)}
          target="_blank"
          rel="noopener noreferrer"
          className="footer-gh-link"
        >
          GitHub
        </a>
        <span aria-hidden="true">·</span>
        <button className="icon-button" title="Over Taxi Prijs" aria-label="Over Taxi Prijs" onClick={() => setPanel('info')}>ⓘ</button>
      </footer>
    </div>
  );
}
