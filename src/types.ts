import type { VehicleCategory } from './lib/tariffs';

export interface GeoAddress {
  id: string;
  label: string;
  street?: string;
  houseNumber?: string;
  postalCode?: string;
  city?: string;
  lat: number;
  lon: number;
}

export interface StopPoint {
  id: string;
  query: string;
  address: GeoAddress | null;
}

export type RouteChoiceKind = 'fastest' | 'shortest' | 'longest';

export interface RouteGeometryPoint {
  lat: number;
  lon: number;
}

export interface CalculatedRouteOption {
  id: string;
  kind: RouteChoiceKind;
  label: string;
  summary: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RouteGeometryPoint[];
  bbox: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
}

export interface RouteSet {
  options: CalculatedRouteOption[];
  singleRouteOnly: boolean;
  /** True when a requested alternative timed out, failed, or was invalid. Never means the missing route was confirmed absent. */
  alternativesIncomplete: boolean;
  calculatedAt: string;
  signature: string;
}

export type TripType = 'single' | 'return';
export type AgreedPriceScope = 'total' | 'per_ride';
export type PaymentMethod = 'pin' | 'cash' | 'invoice' | 'tikkie';
/** Which of the two valid Europe/Amsterdam instants the user chose during the autumn fallback. */
export type AmsterdamDstChoice = 'cest' | 'cet';

export interface BookingDraft {
  open: boolean;
  firstName: string;
  lastName: string;
  phone: string;
  passengerCountInput: string;
  paymentMethod: PaymentMethod;
  outboundDate: string; // YYYY-MM-DD
  outboundTime: string; // HH:MM
  tripType: TripType;
  agreedPriceInput: string;
  agreedPriceTouched: boolean;
  agreedPriceScope: AgreedPriceScope;
  returnDate: string; // YYYY-MM-DD
  returnTime: string; // HH:MM
  returnPickupQuery: string;
  returnPickup: GeoAddress | null;
  returnDestinationQuery: string;
  returnDestination: GeoAddress | null;
  returnStops: StopPoint[];
  returnCustomized: boolean;
  returnSelectedKind: RouteChoiceKind;
  /** Stable per-booking identity. Not derived from customer data. */
  outboundEventId: string;
  returnEventId: string;
  outboundSequence: number;
  returnSequence: number;
  outboundExportFingerprint: string;
  returnExportFingerprint: string;
  outboundDstChoice: AmsterdamDstChoice | '';
  returnDstChoice: AmsterdamDstChoice | '';
}

export interface AppDraftSession {
  version: 1;
  createdAt?: string;
  savedAt: string;
  pickupQuery: string;
  pickup: GeoAddress | null;
  destinationQuery: string;
  destination: GeoAddress | null;
  stops: StopPoint[];
  category: VehicleCategory;
  selectedRouteKind: RouteChoiceKind;
  booking: BookingDraft;
}
