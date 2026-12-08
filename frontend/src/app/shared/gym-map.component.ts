import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';

export interface MapPoint {
  lat: number;
  lng: number;
  label?: string;
}

/** Centro inicial cuando no hay ningún punto (Colombia). */
const CENTRO_POR_DEFECTO: L.LatLngTuple = [4.6, -74.1];

/**
 * Mapa de OpenStreetMap (Leaflet). Muestra uno o varios puntos y, si es
 * editable, emite el punto donde se hace clic.
 */
@Component({
  selector: 'app-gym-map',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #map class="gym-map" [style.height]="height()" [class.gym-map--editable]="editable()"></div>`,
  styles: [
    `
      :host {
        display: block;
      }
      .gym-map {
        position: relative;
        z-index: 0;
        width: 100%;
        overflow: hidden;
        border: 1px solid var(--gc-border);
        border-radius: var(--gc-radius-lg, 14px);
        background: var(--gc-surface-2);
      }
      .gym-map--editable {
        cursor: crosshair;
      }
    `,
  ],
})
export class GymMapComponent implements AfterViewInit, OnDestroy {
  readonly points = input<MapPoint[]>([]);
  readonly editable = input(false);
  readonly height = input('320px');
  readonly picked = output<{ lat: number; lng: number }>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private map: L.Map | null = null;
  private readonly markers = L.layerGroup();
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    effect(() => this.render(this.points()));
  }

  ngAfterViewInit(): void {
    const element = this.container().nativeElement;
    const map = L.map(element, { center: CENTRO_POR_DEFECTO, zoom: 5, scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    this.markers.addTo(map);
    map.on('click', (event: L.LeafletMouseEvent) => {
      if (this.editable()) {
        this.picked.emit({ lat: redondear(event.latlng.lat), lng: redondear(event.latlng.lng) });
      }
    });
    // Dentro de un modal el tamaño final llega después de la animación.
    this.resizeObserver = new ResizeObserver(() => map.invalidateSize());
    this.resizeObserver.observe(element);
    this.map = map;
    this.render(this.points());
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  private render(points: MapPoint[]): void {
    const map = this.map;
    if (!map) return;
    this.markers.clearLayers();
    const color = colorPrimario();
    for (const point of points) {
      const marker = L.circleMarker([point.lat, point.lng], {
        radius: 9,
        color,
        weight: 3,
        fillColor: color,
        fillOpacity: 0.55,
      });
      if (point.label) {
        // Nodo de texto: el nombre del gimnasio nunca se interpreta como HTML.
        const etiqueta = document.createElement('span');
        etiqueta.textContent = point.label;
        marker.bindTooltip(etiqueta, { direction: 'top', offset: [0, -8] });
      }
      marker.addTo(this.markers);
    }
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], Math.max(map.getZoom(), 15));
    } else if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as L.LatLngTuple)), {
        padding: [36, 36],
        maxZoom: 14,
      });
    }
  }
}

function redondear(valor: number): number {
  return Math.round(valor * 1e6) / 1e6;
}

function colorPrimario(): string {
  const valor = getComputedStyle(document.documentElement).getPropertyValue('--gc-primary').trim();
  return valor || '#0f766e';
}
