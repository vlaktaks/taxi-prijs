import { PdokGeocodingProvider, type GeocodingProvider } from './geocoding';
import { BRouterRoutingProvider, type RoutingProvider } from './routing';

export interface MapTileConfig {
  id: string;
  urlTemplate: string;
  maxZoom: number;
  attributionHtml: string;
  fixMapUrl: string;
}

export const DEFAULT_TILE_CONFIG: MapTileConfig = {
  id: 'osm-standard',
  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  maxZoom: 19,
  attributionHtml:
    '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>-bijdragers (ODbL)',
  fixMapUrl: 'https://www.openstreetmap.org/fixthemap',
};

export const geocodingProvider: GeocodingProvider = new PdokGeocodingProvider();
export const routingProvider: RoutingProvider = new BRouterRoutingProvider();
