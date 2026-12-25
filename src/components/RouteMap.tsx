import { useEffect, useRef, type MouseEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { CalculatedRouteOption, GeoAddress } from '../types';
import { DEFAULT_TILE_CONFIG } from '../lib/providers';
import { openExternalUrl } from '../lib/external';

interface RouteMapProps {
  pickup: GeoAddress | null;
  stops: GeoAddress[];
  destination: GeoAddress | null;
  routes: CalculatedRouteOption[];
  selectedRouteId: string | null;
  onSelectRoute?: (route: CalculatedRouteOption) => void;
}

const NL_CENTER: [number, number] = [52.155, 5.387]; // Amersfoort (center of NL)
const NL_DEFAULT_ZOOM = 8;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinIcon(text: string, variant: 'pickup' | 'stop' | 'destination'): L.DivIcon {
  return L.divIcon({
    className: `taxi-map-pin taxi-pin-${variant}`,
    html: `<span class="taxi-pin-inner">${escapeHtml(text)}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export default function RouteMap({
  pickup,
  stops,
  destination,
  routes,
  selectedRouteId,
  onSelectRoute,
}: RouteMapProps) {
  const mapElRef = useRef<HTMLDivElement>(null);
  const onSelectRouteRef = useRef(onSelectRoute);
  useEffect(() => {
    onSelectRouteRef.current = onSelectRoute;
  }, [onSelectRoute]);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapElRef.current || mapInstanceRef.current) return;

    const map = L.map(mapElRef.current, {
      center: NL_CENTER,
      zoom: NL_DEFAULT_ZOOM,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.tileLayer(DEFAULT_TILE_CONFIG.urlTemplate, {
      maxZoom: DEFAULT_TILE_CONFIG.maxZoom,
      crossOrigin: true,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    ro.observe(mapElRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const boundsPoints: L.LatLngTuple[] = [];

    // Draw alternative unselected routes first underneath
    for (const route of routes) {
      if (route.id === selectedRouteId) continue;
      const latlngs: L.LatLngTuple[] = route.geometry.map((p) => [p.lat, p.lon]);
      const altLine = L.polyline(latlngs, {
        color: '#6e7585',
        weight: 4,
        opacity: 0.65,
        dashArray: '6 8',
        lineCap: 'round',
        lineJoin: 'round',
      });
      if (onSelectRouteRef.current) {
        altLine.on('click', () => onSelectRouteRef.current?.(route));
      }
      altLine.addTo(group);
    }

    // Draw active selected route on top with dark casing + warm taxi yellow stroke
    const activeRoute =
      routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

    if (activeRoute) {
      const latlngs: L.LatLngTuple[] = activeRoute.geometry.map((p) => [p.lat, p.lon]);
      for (const pt of latlngs) boundsPoints.push(pt);

      L.polyline(latlngs, {
        color: '#0b0c0e',
        weight: 9,
        opacity: 0.92,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(group);

      L.polyline(latlngs, {
        color: '#f5c400',
        weight: 5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(group);
    }

    if (pickup) {
      const pt: L.LatLngTuple = [pickup.lat, pickup.lon];
      boundsPoints.push(pt);
      L.marker(pt, {
        icon: createPinIcon('A', 'pickup'),
        title: `Ophalen: ${pickup.label}`,
      })
        .bindTooltip(`Ophalen: ${escapeHtml(pickup.label)}`, {
          direction: 'top',
          offset: [0, -12],
        })
        .addTo(group);
    }

    stops.forEach((stop, idx) => {
      const pt: L.LatLngTuple = [stop.lat, stop.lon];
      boundsPoints.push(pt);
      L.marker(pt, {
        icon: createPinIcon(String(idx + 1), 'stop'),
        title: `Tussenstop ${idx + 1}: ${stop.label}`,
      })
        .bindTooltip(`Stop ${idx + 1}: ${escapeHtml(stop.label)}`, {
          direction: 'top',
          offset: [0, -12],
        })
        .addTo(group);
    });

    if (destination) {
      const pt: L.LatLngTuple = [destination.lat, destination.lon];
      boundsPoints.push(pt);
      L.marker(pt, {
        icon: createPinIcon('B', 'destination'),
        title: `Bestemming: ${destination.label}`,
      })
        .bindTooltip(`Bestemming: ${escapeHtml(destination.label)}`, {
          direction: 'top',
          offset: [0, -12],
        })
        .addTo(group);
    }

    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, {
        padding: [38, 38],
        maxZoom: 16,
        animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    } else {
      map.setView(NL_CENTER, NL_DEFAULT_ZOOM);
    }
  }, [pickup, stops, destination, routes, selectedRouteId]);

  const handleExternalClick = (url: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    void openExternalUrl(url).catch(() => {});
  };

  return (
    <div className="map-shell">
      <div
        ref={mapElRef}
        className="map-canvas"
        role="region"
        aria-label="Routekaart OpenStreetMap"
      />
      <div className="map-attribution">
        <span>
          Kaartgegevens ©{' '}
          <a
            href="https://www.openstreetmap.org/copyright"
            onClick={handleExternalClick('https://www.openstreetmap.org/copyright')}
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenStreetMap
          </a>
          -bijdragers (ODbL)
        </span>
        <span aria-hidden="true">·</span>
        <a
          href="https://www.openstreetmap.org/fixthemap"
          onClick={handleExternalClick('https://www.openstreetmap.org/fixthemap')}
          target="_blank"
          rel="noopener noreferrer"
        >
          Kaartfout melden
        </a>
      </div>
    </div>
  );
}
