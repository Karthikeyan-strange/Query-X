import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { CircleAlert, CloudRain, LocateFixed, RotateCcw, Warehouse } from 'lucide-react'
import L from 'leaflet'
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import cycloneImg from '../../assets/cyclone-hazard.png'
import {
  baseOperationalMarkers,
  deliveryRoutes,
  hazardSimulationPhases,
  type DeliveryMapMarker,
  type DeliveryMarkerKind,
  type DeliveryRoute,
  type DisruptionKind,
} from '../../data/deliveryMapData'

type MapFilters = Record<DeliveryMarkerKind | 'routes', boolean>
const tamilNaduCenter: [number, number] = [11.15, 78.45]
const initialZoom = 7

const svgIcons = {
  warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-6h6v6"/></svg>`,
  shipment: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>`,
  destination: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  flood: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 3v7"/><path d="M8.5 7.5 12 11l3.5-3.5"/></svg>`,
  cyclone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4c-4 0-7 2-8 5 3-1 6 1 6 4 0 4-4 7-9 7-3 0-6-1-7-4"/><path d="M3 20c4 0 7-2 8-5-3 1-6-1-6-4 0-4 4-7 9-7"/></svg>`,
  roadClosure: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="6" rx="1"/><path d="m7 7 4 6"/><path d="m13 7 4 6"/><path d="M6 13v6"/><path d="M18 13v6"/></svg>`,
  strike: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m6.5 6.5 11 11"/></svg>`,
  heavyRain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M8 19v2"/><path d="M12 17v4"/><path d="M16 19v2"/></svg>`,
}

const markerStyles: Record<DeliveryMarkerKind, { svg: string; className: string; label: string }> = {
  warehouse: { svg: svgIcons.warehouse, className: 'map-marker-warehouse delivery-marker-warehouse', label: 'Warehouse' },
  shipment: { svg: svgIcons.shipment, className: 'map-marker-shipment delivery-marker-shipment', label: 'Shipment' },
  destination: { svg: svgIcons.destination, className: 'map-marker-destination delivery-marker-destination', label: 'Delivery destination' },
  disruption: { svg: svgIcons.flood, className: 'map-marker-disruption delivery-marker-disruption', label: 'Regional disruption' },
}

const hazardCircleColors: Record<DisruptionKind, string> = {
  Flood: '#2563eb',
  'Cyclone watch': '#7c3aed',
  'Road closure': '#ea580c',
  'Transport strike': '#dc2626',
  'Heavy rain': '#0284c7',
}

function getDisruptionSvg(disruptionKind?: DisruptionKind): string {
  switch (disruptionKind) {
    case 'Flood': return svgIcons.flood
    case 'Cyclone watch': return svgIcons.cyclone
    case 'Road closure': return svgIcons.roadClosure
    case 'Transport strike': return svgIcons.strike
    case 'Heavy rain': return svgIcons.heavyRain
    default: return svgIcons.flood
  }
}

function markerIcon(kind: DeliveryMarkerKind, disruptionKind?: DisruptionKind, severity?: string) {
  if (kind === 'disruption' && disruptionKind === 'Cyclone watch') {
    return L.divIcon({
      className: 'delivery-marker-icon',
      html: `<span class="cyclone-marker-wrap" aria-hidden="true"><img class="cyclone-marker-img" src="${cycloneImg}" alt="Cyclone" /></span>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
      popupAnchor: [0, -20],
    })
  }
  const marker = markerStyles[kind]
  const modifier = disruptionKind ? ` map-marker-${disruptionKind.toLowerCase().replaceAll(' ', '-')}` : ''
  const pulseClass = kind === 'disruption' && severity !== 'low' ? ' is-hazard-pulse' : ''
  const svg = kind === 'disruption' ? getDisruptionSvg(disruptionKind) : marker.svg
  return L.divIcon({
    className: 'delivery-marker-icon',
    html: `<span class="delivery-marker ${marker.className}${modifier}${pulseClass}" aria-hidden="true"><span>${svg}</span></span>`,
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -37],
  })
}

const markerIcons = new Map<string, L.DivIcon>()
function getMarkerIcon(kind: DeliveryMarkerKind, disruptionKind?: DisruptionKind, severity?: string) {
  const key = `${kind}-${disruptionKind ?? ''}-${severity ?? ''}`
  const cached = markerIcons.get(key)
  if (cached) return cached
  const icon = markerIcon(kind, disruptionKind, severity)
  markerIcons.set(key, icon)
  return icon
}

function MapViewportController() {
  const map = useMap()
  useEffect(() => {
    const container = map.getContainer()
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    const resetMap = () => map.setView(tamilNaduCenter, initialZoom)
    observer.observe(container)
    window.addEventListener('delivery-map-reset', resetMap)
    return () => { observer.disconnect(); window.removeEventListener('delivery-map-reset', resetMap) }
  }, [map])
  return <button className="map-reset-control" type="button" title="Reset map view" aria-label="Reset map view" onClick={() => map.setView(tamilNaduCenter, initialZoom)}><LocateFixed size={16} /></button>
}

type MapLayerProps = MapFilters & {
  markers: DeliveryMapMarker[]
  routeData: DeliveryRoute[]
  routeStatuses: Record<string, { status: string; details: string }>
}

function MapTiles({
  warehouse: showWarehouses,
  shipment: showShipments,
  destination: showDestinations,
  disruption: showDisruptions,
  routes: showRoutes,
  markers,
  routeData,
  routeStatuses,
}: MapLayerProps) {
  const [loading, setLoading] = useState(true)
  const [tileError, setTileError] = useState(false)
  const visible = useMemo(() => markers.filter((marker) => ({
    warehouse: showWarehouses,
    shipment: showShipments,
    destination: showDestinations,
    disruption: showDisruptions,
  })[marker.kind]), [markers, showWarehouses, showShipments, showDestinations, showDisruptions])

  return <>
    <TileLayer
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
      eventHandlers={{
        loading: () => { setLoading(true); setTileError(false) },
        load: () => setLoading(false),
        tileerror: () => { setLoading(false); setTileError(true) },
      }}
    />
    {showRoutes && routeData.map((route, index) => {
      const liveRoute = routeStatuses[route.id]
      const routeStatus = liveRoute?.status || route.status
      const routeDetails = liveRoute?.details || route.details
      const isRisk = routeStatus.toLowerCase().includes('delay') || routeStatus.toLowerCase().includes('alert') || routeStatus.toLowerCase().includes('suspend')
      return (
        <Polyline
          key={route.id}
          positions={route.positions}
          pathOptions={{
            color: isRisk ? '#dc2626' : ['#835b42', '#0a8080', '#b47c00'][index % 3],
            weight: isRisk ? 4.5 : 3.5,
            opacity: 0.85,
            dashArray: index === 2 || isRisk ? '7 7' : undefined,
          }}
        >
          <Popup>
            <div className="delivery-popup">
              <span className="route-risk-badge">{isRisk ? '⚠️ Risk Flag:' : '✓ Corridor:'} {routeStatus}</span>
              <b>{route.name}</b>
              <span>{routeStatus}</span>
              <small>{routeDetails}</small>
            </div>
          </Popup>
        </Polyline>
      )
    })}

    {showDisruptions && visible
      .filter((m) => m.kind === 'disruption' && m.radiusMeters)
      .map((hazard) => {
        const color = hazard.disruptionKind ? hazardCircleColors[hazard.disruptionKind] : '#dc2626'
        return (
          <Circle
            key={`zone-${hazard.id}`}
            center={hazard.position}
            radius={hazard.radiusMeters || 18000}
            pathOptions={{
              color,
              fillColor: color,
              fillOpacity: hazard.severity === 'high' ? 0.18 : 0.11,
              weight: 1.5,
              dashArray: '4 4',
            }}
          />
        )
      })}

    {visible.map((marker) => (
      <Marker
        key={marker.id}
        position={marker.position}
        icon={getMarkerIcon(marker.kind, marker.disruptionKind, marker.severity)}
        title={`${markerStyles[marker.kind].label}: ${marker.name}`}
        alt={`${markerStyles[marker.kind].label}: ${marker.name}`}
      >
        <Popup><MarkerPopup marker={marker} /></Popup>
      </Marker>
    ))}
    <MapViewportController />
    {loading && <div className="map-message map-loading" role="status"><span className="map-spinner" />Loading OpenStreetMap tiles…</div>}
    {tileError && <div className="map-message map-tile-error" role="status"><CircleAlert size={15} /> Some map tiles could not load. Check your connection or try panning.</div>}
  </>
}

function MarkerPopup({ marker }: { marker: DeliveryMapMarker }) {
  const style = markerStyles[marker.kind]
  return <div className="delivery-popup">
    <span className={`popup-kind ${style.className}`}>{marker.disruptionKind || style.label}</span>
    <b>{marker.name}</b><span>{marker.location}</span>
    <strong className={marker.kind === 'disruption' ? 'popup-status-alert' : ''}>{marker.status}</strong>
    <small>{marker.details}</small>
  </div>
}

class MapErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() { return { hasError: true } }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Delivery map failed to render', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) return <div className="delivery-map-fallback" role="alert"><CircleAlert size={22} /><b>Map could not be displayed</b><span>Refresh the dashboard to try loading the map again.</span><button onClick={() => window.location.reload()}><RotateCcw size={14} /> Refresh map</button></div>
    return this.props.children
  }
}

export interface DeliveryMapProps {
  markers?: DeliveryMapMarker[]
  routes?: DeliveryRoute[]
}

export default function DeliveryMap({ markers, routes = deliveryRoutes }: DeliveryMapProps) {
  const [filters, setFilters] = useState<MapFilters>({ warehouse: true, shipment: true, destination: true, disruption: true, routes: true })
  const [phaseIndex, setPhaseIndex] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => {
      setPhaseIndex((prev) => (prev + 1) % hazardSimulationPhases.length)
    }, 4500)
    return () => clearInterval(timer)
  }, [])

  const currentPhase = hazardSimulationPhases[phaseIndex]
  const activeMarkers = useMemo(() => {
    if (markers) return markers
    return [...baseOperationalMarkers, ...currentPhase.disruptions]
  }, [markers, currentPhase])

  function toggle(key: keyof MapFilters) { setFilters((current) => ({ ...current, [key]: !current[key] })) }

  const hazardLegend: Array<{ label: string; className: string; svg: string }> = [
    { label: 'Flood', className: 'map-marker-flood', svg: svgIcons.flood },
    { label: 'Cyclone', className: 'map-marker-cyclone-watch', svg: svgIcons.cyclone },
    { label: 'Road closure', className: 'map-marker-road-closure', svg: svgIcons.roadClosure },
    { label: 'Heavy rain', className: 'map-marker-heavy-rain', svg: svgIcons.heavyRain },
    { label: 'Strike', className: 'map-marker-transport-strike', svg: svgIcons.strike },
  ]

  return <section className="panel map-panel delivery-map-panel">
    <div className="panel-heading map-heading">
      <div>
        <span className="section-kicker">LIVE REGIONAL INTELLIGENCE</span>
        <h2>Regional disruptions <span className="live-pill"><i /> LIVE</span></h2>
        <p>Tamil Nadu · OpenStreetMap · Automatic hazard simulation across corridors</p>
      </div>
      <button className="map-reset-button" type="button" title="Reset map view" onClick={() => window.dispatchEvent(new CustomEvent('delivery-map-reset'))}>
        <RotateCcw size={15} /><span>Reset</span>
      </button>
    </div>

    <div className="sim-controls-bar">
      <div className="sim-phase-info">
        <span className="sim-tick-pill">{currentPhase.tickLabel}</span>
        <b>{currentPhase.phaseName}</b>
        <span style={{ color: '#7b6d65' }}>· {currentPhase.disruptions.length} active hazards · auto-updating</span>
      </div>
    </div>

    <div className="map-filter-bar">
      <span className="pill-bar-label">LAYER PILLS:</span>
      <button
        type="button"
        className={`map-pill ${filters.warehouse && filters.disruption && filters.routes ? 'active' : ''}`}
        onClick={() => setFilters({ warehouse: true, shipment: true, destination: true, disruption: true, routes: true })}
      >
        All Layers
      </button>
      <button
        type="button"
        className={`map-pill ${filters.warehouse ? 'active' : ''}`}
        onClick={() => toggle('warehouse')}
      >
        <Warehouse size={13} /> Hubs
      </button>
      <button
        type="button"
        className={`map-pill ${filters.disruption ? 'active' : ''}`}
        onClick={() => toggle('disruption')}
      >
        <CloudRain size={13} /> Hazards
      </button>
      <button
        type="button"
        className={`map-pill ${filters.routes ? 'active' : ''}`}
        onClick={() => toggle('routes')}
      >
        <span className="route-filter-glyph" /> Routes
      </button>
    </div>

    <div className="delivery-map-frame">
      <MapErrorBoundary>
        <MapContainer center={tamilNaduCenter} zoom={initialZoom} minZoom={5} maxZoom={18} scrollWheelZoom zoomControl className="delivery-leaflet-map">
          <MapTiles {...filters} markers={activeMarkers} routeData={routes} routeStatuses={currentPhase.routeStatuses} />
        </MapContainer>
      </MapErrorBoundary>
    </div>

    <div className="delivery-map-legend" aria-label="Map marker legend">
      {(['warehouse', 'shipment', 'destination'] as DeliveryMarkerKind[]).map((kind) => (
        <span className="legend-chip" key={kind}>
          <i className={`legend-svg-badge ${markerStyles[kind].className}`} dangerouslySetInnerHTML={{ __html: markerStyles[kind].svg }} />
          {markerStyles[kind].label}
        </span>
      ))}
      {hazardLegend.map((h) => (
        <span className="legend-chip" key={h.label}>
          {h.label === 'Cyclone' ? (
            <img className="legend-cyclone-img" src={cycloneImg} alt="Cyclone" />
          ) : (
            <i className={`legend-svg-badge ${h.className}`} dangerouslySetInnerHTML={{ __html: h.svg }} />
          )}
          {h.label}
        </span>
      ))}
      <span><i className="legend-route" />Delivery route</span>
    </div>
  </section>
}
