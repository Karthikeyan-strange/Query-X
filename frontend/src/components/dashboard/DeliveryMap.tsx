import { Component, Fragment, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { AlertCircle, CircleAlert, Clock3, CloudRain, LocateFixed, RotateCcw, Warehouse } from 'lucide-react'
import L from 'leaflet'
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import cycloneImg from '../../assets/cyclone-hazard.png'
import {
  deliveryRoutes,
  getPhaseForCurrentTime,
  regionalWarehouses,
  type DeliveryMapMarker,
  type DeliveryMarkerKind,
  type DeliveryRoute,
  type DisruptionKind,
  type LatLng,
} from '../../data/deliveryMapData'

type MapFilters = Record<DeliveryMarkerKind | 'routes', boolean>
const tamilNaduCenter: [number, number] = [11.15, 78.45]
const initialZoom = 7

const svgIcons = {
  warehouse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-6h6v6"/></svg>`,
  complaint: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><circle cx="12" cy="14" r=".6" fill="currentColor"/></svg>`,
  flood: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M12 3v7"/><path d="M8.5 7.5 12 11l3.5-3.5"/></svg>`,
  cyclone: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4c-4 0-7 2-8 5 3-1 6 1 6 4 0 4-4 7-9 7-3 0-6-1-7-4"/><path d="M3 20c4 0 7-2 8-5-3 1-6-1-6-4 0-4 4-7 9-7"/></svg>`,
  roadClosure: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="6" rx="1"/><path d="m7 7 4 6"/><path d="m13 7 4 6"/><path d="M6 13v6"/><path d="M18 13v6"/></svg>`,
  strike: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m6.5 6.5 11 11"/></svg>`,
  heavyRain: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/><path d="M8 19v2"/><path d="M12 17v4"/><path d="M16 19v2"/></svg>`,
}

const markerStyles: Record<DeliveryMarkerKind, { svg: string; className: string; label: string }> = {
  warehouse: { svg: svgIcons.warehouse, className: 'map-marker-warehouse delivery-marker-warehouse', label: 'Nearby warehouse' },
  complaint: { svg: svgIcons.complaint, className: 'map-marker-complaint', label: 'Active complaint' },
  disruption: { svg: svgIcons.flood, className: 'map-marker-disruption delivery-marker-disruption', label: 'Regional disruption' },
}

const hazardCircleColors: Record<DisruptionKind, string> = {
  Flood: '#2563eb',
  'Cyclone watch': '#7c3aed',
  'Road closure': '#ea580c',
  'Transport strike': '#dc2626',
  'Heavy rain': '#0284c7',
}

const CITY_COORDINATES: Array<{ keys: string[]; base: LatLng }> = [
  { keys: ['chennai', 'adyar'], base: [13.0427, 80.2407] },
  { keys: ['coimbatore'], base: [11.0168, 76.9558] },
  { keys: ['madurai'], base: [9.9252, 78.1198] },
  { keys: ['salem'], base: [11.6643, 78.1460] },
  { keys: ['erode'], base: [11.3410, 77.7172] },
  { keys: ['trichy', 'tiruchirappalli'], base: [10.7905, 78.7047] },
  { keys: ['vellore'], base: [12.9165, 79.1325] },
  { keys: ['cuddalore'], base: [11.7480, 79.7714] },
  { keys: ['nagapattinam'], base: [10.7656, 79.8428] },
]

function getComplaintPosition(location: string, indexInCity: number): LatLng {
  const lower = location.toLowerCase()
  const found = CITY_COORDINATES.find((c) => c.keys.some((k) => lower.includes(k))) || CITY_COORDINATES[0]
  if (indexInCity === 0) return found.base
  const angle = (indexInCity * 137.5 * Math.PI) / 180
  const dist = 0.055 + (indexInCity % 3) * 0.025
  return [
    Number((found.base[0] + Math.sin(angle) * dist).toFixed(4)),
    Number((found.base[1] + Math.cos(angle) * dist).toFixed(4)),
  ]
}

function getNearbyWarehouses(complaintMarkers: DeliveryMapMarker[]): DeliveryMapMarker[] {
  if (complaintMarkers.length === 0) return []
  const matchedIds = new Set<string>()
  complaintMarkers.forEach((cm) => {
    let bestHub: DeliveryMapMarker | null = null
    let bestDist = Infinity
    for (const hub of regionalWarehouses) {
      const dLat = hub.position[0] - cm.position[0]
      const dLon = hub.position[1] - cm.position[1]
      const dist = dLat * dLat + dLon * dLon
      if (dist < bestDist) {
        bestDist = dist
        bestHub = hub
      }
    }
    if (bestHub) matchedIds.add(bestHub.id)
  })
  return regionalWarehouses.filter((h) => matchedIds.has(h.id))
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

function getRouteTone(status: string): { color: string; glow: string; level: 'ok' | 'warn' | 'alert' } {
  const s = status.toLowerCase()
  if (s.includes('suspend') || s.includes('alert') || s.includes('delay') || s.includes('block')) {
    return { color: '#dc2626', glow: '#f87171', level: 'alert' }
  }
  if (s.includes('watch') || s.includes('slow') || s.includes('advisory') || s.includes('minor')) {
    return { color: '#d97706', glow: '#fbbf24', level: 'warn' }
  }
  return { color: '#0d9488', glow: '#2dd4bf', level: 'ok' }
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
    const t = setTimeout(() => map.invalidateSize({ pan: false }), 150)
    return () => { clearTimeout(t); observer.disconnect(); window.removeEventListener('delivery-map-reset', resetMap) }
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
  complaint: showComplaints,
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
    complaint: showComplaints,
    disruption: showDisruptions,
  })[marker.kind]), [markers, showWarehouses, showComplaints, showDisruptions])

  return <>
    <TileLayer
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
      eventHandlers={{
        loading: () => { setLoading(true); setTileError(false) },
        load: () => setLoading(false),
        tileerror: () => { setLoading(false); setTileError(true) },
      }}
    />

    {/* Nearby Hub Coverage Halos */}
    {showWarehouses && visible
      .filter((m) => m.kind === 'warehouse')
      .map((hub) => (
        <Circle
          key={`hub-halo-${hub.id}`}
          center={hub.position}
          radius={20000}
          pathOptions={{
            color: '#5c402f',
            fillColor: '#92582b',
            fillOpacity: 0.08,
            weight: 1,
            opacity: 0.35,
          }}
        />
      ))}

    {/* Glowing Multi-Layer Animated Delivery Corridors */}
    {showRoutes && routeData.map((route) => {
      const liveRoute = routeStatuses[route.id]
      const routeStatus = liveRoute?.status || route.status
      const routeDetails = liveRoute?.details || route.details
      const tone = getRouteTone(routeStatus)
      return (
        <Fragment key={route.id}>
          <Polyline
            positions={route.positions}
            pathOptions={{
              color: tone.glow,
              weight: 10,
              opacity: 0.22,
              lineCap: 'round',
              lineJoin: 'round',
            }}
          />
          <Polyline
            positions={route.positions}
            pathOptions={{
              color: tone.color,
              weight: 3.8,
              opacity: 0.9,
              dashArray: '10 8',
              lineCap: 'round',
              className: 'route-flow-line',
            }}
          >
            <Popup>
              <div className="delivery-popup">
                <span className="route-risk-badge">{tone.level === 'ok' ? '✓ Corridor:' : '⚠️ Risk Flag:'} {routeStatus}</span>
                <b>{route.name}</b>
                <span>{routeStatus}</span>
                <small>{routeDetails}</small>
              </div>
            </Popup>
          </Polyline>
        </Fragment>
      )
    })}

    {/* Hazard Impact Zones */}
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
              fillOpacity: hazard.severity === 'high' ? 0.16 : 0.10,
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
    {loading && <div className="map-message map-loading" role="status"><span className="map-spinner" />Loading map tiles…</div>}
    {tileError && <div className="map-message map-tile-error" role="status"><CircleAlert size={15} /> Some map tiles could not load. Check your connection or try panning.</div>}
  </>
}

function MarkerPopup({ marker }: { marker: DeliveryMapMarker }) {
  const style = markerStyles[marker.kind]
  return <div className="delivery-popup">
    <span className={`popup-kind ${style.className}`}>{marker.disruptionKind || style.label}</span>
    <b>{marker.name}</b><span>{marker.location}</span>
    <strong className={marker.kind === 'disruption' || marker.kind === 'complaint' ? 'popup-status-alert' : ''}>{marker.status}</strong>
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

export interface MapComplaintInput {
  id: string
  customer: string
  order: string
  category: string
  location: string
  priority: string
  status: string
  summary: string
}

export interface DeliveryMapProps {
  complaints?: MapComplaintInput[]
  markers?: DeliveryMapMarker[]
  routes?: DeliveryRoute[]
}

interface HubWeather {
  city: string
  temp: number
  wind: number
  rain: number
  code: number
}

const WEATHER_HUBS = [
  { city: 'Chennai', lat: 13.0827, lon: 80.2707 },
  { city: 'Coimbatore', lat: 11.0168, lon: 76.9558 },
  { city: 'Madurai', lat: 9.9252, lon: 78.1198 },
  { city: 'Salem', lat: 11.6643, lon: 78.1460 },
  { city: 'Nagapattinam', lat: 10.7656, lon: 79.8428 },
]

export default function DeliveryMap({ complaints = [], markers, routes = deliveryRoutes }: DeliveryMapProps) {
  const [filters, setFilters] = useState<MapFilters>({ warehouse: true, complaint: true, disruption: true, routes: true })
  const [now, setNow] = useState(() => new Date())
  const [liveWeather, setLiveWeather] = useState<Record<string, HubWeather>>({})

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 30000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const fetchLiveWeather = () => {
      const lats = WEATHER_HUBS.map((h) => h.lat).join(',')
      const lons = WEATHER_HUBS.map((h) => h.lon).join(',')
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,precipitation,wind_speed_10m,weather_code`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!Array.isArray(data)) return
          const map: Record<string, HubWeather> = {}
          data.forEach((item: any, idx: number) => {
            const hub = WEATHER_HUBS[idx]
            if (hub && item?.current) {
              map[hub.city.toLowerCase()] = {
                city: hub.city,
                temp: Number(item.current.temperature_2m ?? 0),
                wind: Number(item.current.wind_speed_10m ?? 0),
                rain: Number(item.current.precipitation ?? 0),
                code: Number(item.current.weather_code ?? 0),
              }
            }
          })
          setLiveWeather(map)
        })
        .catch(() => {})
    }
    fetchLiveWeather()
    const weatherTimer = setInterval(fetchLiveWeather, 300000)
    return () => clearInterval(weatherTimer)
  }, [])

  const currentPhase = useMemo(() => getPhaseForCurrentTime(now), [now])
  const liveClockLabel = useMemo(
    () => now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    [now]
  )

  const complaintMarkers = useMemo<DeliveryMapMarker[]>(() => {
    const cityCounts: Record<string, number> = {}
    return complaints
      .filter((c) => c.status !== 'Resolved')
      .map((c) => {
        const key = c.location.toLowerCase()
        const idx = cityCounts[key] || 0
        cityCounts[key] = idx + 1
        return {
          id: `cmp-pin-${c.id}`,
          kind: 'complaint',
          name: `${c.id} · ${c.customer}`,
          location: c.location,
          status: `${c.priority} · ${c.status}`,
          details: `Order ${c.order} (${c.category}) — ${c.summary}`,
          position: getComplaintPosition(c.location, idx),
        }
      })
  }, [complaints])

  const nearbyWarehouses = useMemo(
    () => getNearbyWarehouses(complaintMarkers),
    [complaintMarkers]
  )

  const activeMarkers = useMemo(() => {
    if (markers) return markers
    const combined = [...nearbyWarehouses, ...complaintMarkers, ...currentPhase.disruptions]
    if (Object.keys(liveWeather).length === 0) return combined
    return combined.map((m) => {
      const locLower = m.location.toLowerCase()
      const matched = Object.values(liveWeather).find((w) => locLower.includes(w.city.toLowerCase()))
      if (!matched) return m
      return {
        ...m,
        details: `${m.details} · Live Open-Meteo: ${matched.temp}°C, Wind ${matched.wind} km/h, Rain ${matched.rain} mm`,
      }
    })
  }, [markers, nearbyWarehouses, complaintMarkers, currentPhase, liveWeather])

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
        <h2>Regional disruptions <span className="live-pill"><i /> REAL-TIME</span></h2>
        <p>Active complaints, nearby hubs &amp; live hazards across Tamil Nadu</p>
      </div>
      <button className="map-reset-button" type="button" title="Reset map view" onClick={() => window.dispatchEvent(new CustomEvent('delivery-map-reset'))}>
        <RotateCcw size={15} /><span>Reset</span>
      </button>
    </div>

    <div className="sim-controls-bar">
      <div className="sim-phase-info">
        <span className="sim-tick-pill"><Clock3 size={11} /> {liveClockLabel}</span>
        <b>{currentPhase.phaseName}</b>
        <span style={{ color: '#7b6d65' }}>
          · {complaintMarkers.length} active complaints · {nearbyWarehouses.length} nearby hubs · {currentPhase.disruptions.length} hazards
          {liveWeather.chennai ? ` · Open-Meteo: Chennai ${liveWeather.chennai.temp}°C` : ''}
        </span>
      </div>
    </div>

    <div className="corridor-strip">
      {routes.map((route) => {
        const status = currentPhase.routeStatuses[route.id]?.status || route.status
        const tone = getRouteTone(status)
        return (
          <div className="corridor-chip" key={route.id}>
            <span className={`corridor-dot ${tone.level}`} />
            <div className="corridor-chip-copy">
              <b>{route.name}</b>
              <small>{status}</small>
            </div>
          </div>
        )
      })}
    </div>

    <div className="map-filter-bar">
      <span className="pill-bar-label">LAYER PILLS:</span>
      <button
        type="button"
        className={`map-pill ${filters.complaint && filters.warehouse && filters.disruption && filters.routes ? 'active' : ''}`}
        onClick={() => setFilters({ warehouse: true, complaint: true, disruption: true, routes: true })}
      >
        All Layers
      </button>
      <button
        type="button"
        className={`map-pill ${filters.complaint ? 'active' : ''}`}
        onClick={() => toggle('complaint')}
      >
        <AlertCircle size={13} /> Complaints ({complaintMarkers.length})
      </button>
      <button
        type="button"
        className={`map-pill ${filters.warehouse ? 'active' : ''}`}
        onClick={() => toggle('warehouse')}
      >
        <Warehouse size={13} /> Nearby Hubs ({nearbyWarehouses.length})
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

    <div className="delivery-map-frame" style={{ height: '440px', minHeight: '420px' }}>
      <MapErrorBoundary>
        <MapContainer center={tamilNaduCenter} zoom={initialZoom} minZoom={5} maxZoom={18} scrollWheelZoom zoomControl className="delivery-leaflet-map" style={{ height: '100%', minHeight: '420px', width: '100%' }}>
          <MapTiles {...filters} markers={activeMarkers} routeData={routes} routeStatuses={currentPhase.routeStatuses} />
        </MapContainer>
      </MapErrorBoundary>
    </div>

    <div className="delivery-map-legend" aria-label="Map marker legend">
      <span className="legend-chip">
        <i className={`legend-svg-badge ${markerStyles.complaint.className}`} dangerouslySetInnerHTML={{ __html: markerStyles.complaint.svg }} />
        Active complaint
      </span>
      <span className="legend-chip">
        <i className={`legend-svg-badge ${markerStyles.warehouse.className}`} dangerouslySetInnerHTML={{ __html: markerStyles.warehouse.svg }} />
        Nearby warehouse
      </span>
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
      <span><i className="legend-route" />Animated corridor</span>
    </div>
  </section>
}
