import { calculateFare, formatEuroCents, type FareBreakdown, type TariffSchedule } from '../lib/tariffs';

export default function Maximum({ fare, official }: { fare: FareBreakdown; official: TariffSchedule | null }) {
  if (!fare.isCustom) return null;
  if (!official) return <p>Geen gepubliceerd maximumtarief voor deze datum.</p>;
  const maximum = calculateFare({
    category: fare.category, schedule: official, distanceMeters: fare.billedDistanceMeters,
    durationSeconds: fare.billedDurationSeconds,
  });
  const exceeds = fare.totalCents > maximum.totalCents;
  return <p className={exceeds ? 'inline-banner is-warning' : 'tariff-nuance'}>
    Indicatie maximumtarief ({official.validFrom.slice(0, 4)}): {formatEuroCents(maximum.totalCents)}.
    {exceeds && ' Je berekening ligt boven deze indicatie. Voor de opstapmarkt gelden maxima per tariefonderdeel. Spreek een vaste ritprijs vóór vertrek af.'}
  </p>;
}
