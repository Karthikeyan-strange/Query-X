export type LatLng = [latitude: number, longitude: number]
export type DeliveryMarkerKind = 'warehouse' | 'shipment' | 'destination' | 'disruption'
export type DisruptionKind = 'Flood' | 'Cyclone watch' | 'Road closure' | 'Transport strike' | 'Heavy rain'

export interface DeliveryMapMarker {
  id: string
  kind: DeliveryMarkerKind
  name: string
  location: string
  status: string
  details: string
  position: LatLng
  disruptionKind?: DisruptionKind
  severity?: 'low' | 'moderate' | 'high'
  radiusMeters?: number
}

export interface DeliveryRoute {
  id: string
  name: string
  status: string
  details: string
  positions: LatLng[]
}

export interface HazardSimulationPhase {
  tickLabel: string
  phaseName: string
  disruptions: DeliveryMapMarker[]
  routeStatuses: Record<string, { status: string; details: string }>
}

export const baseOperationalMarkers: DeliveryMapMarker[] = [
  { id: 'wh-chennai-north', kind: 'warehouse', name: 'Chennai North Distribution Centre', location: 'Madhavaram, Chennai', status: 'Operational', details: 'Regional sort hub · 1,240 parcels processed today', position: [13.1486, 80.2306] },
  { id: 'wh-coimbatore', kind: 'warehouse', name: 'Coimbatore Fulfilment Hub', location: 'Neelambur, Coimbatore', status: 'Operational', details: 'Western region warehouse · 680 parcels processed today', position: [11.0582, 77.0867] },
  { id: 'wh-madurai', kind: 'warehouse', name: 'Madurai South Depot', location: 'Kappalur, Madurai', status: 'Operational', details: 'Southern region cross-dock · 410 parcels processed today', position: [9.8601, 78.0821] },
  { id: 'shipment-78420319', kind: 'shipment', name: 'Shipment TN-78420319', location: 'Chennai North Hub', status: 'Delayed · In transit', details: 'Last scan 36 minutes ago · Destination: Adyar, Chennai', position: [13.0732, 80.2211] },
  { id: 'shipment-78419852', kind: 'shipment', name: 'Shipment TN-78419852', location: 'Salem Transit Hub', status: 'In transit', details: 'On schedule · Destination: Gandhipuram, Coimbatore', position: [11.6643, 78.1460] },
  { id: 'shipment-78417643', kind: 'shipment', name: 'Shipment TN-78417643', location: 'Tiruchirappalli Transit Hub', status: 'In transit', details: 'Arrived at transit hub · Destination: Anna Nagar, Madurai', position: [10.7905, 78.7047] },
  { id: 'destination-adyar', kind: 'destination', name: 'Delivery · Adyar', location: 'Adyar, Chennai', status: 'Delivery delayed', details: 'Customer Arun Kumar · Order TN-78420319 · ETA pending regional clearance', position: [13.0012, 80.2565] },
  { id: 'destination-coimbatore', kind: 'destination', name: 'Delivery · Gandhipuram', location: 'Gandhipuram, Coimbatore', status: 'Out for delivery', details: 'Customer Meera Iyer · Order TN-78419852 · Estimated before 6:00 PM', position: [11.0183, 76.9674] },
  { id: 'destination-madurai', kind: 'destination', name: 'Delivery · Anna Nagar', location: 'Anna Nagar, Madurai', status: 'In transit', details: 'Customer S. Venkatesh · Order TN-78417643 · Estimated tomorrow, 11:00 AM', position: [9.9366, 78.1378] },
]

export const hazardSimulationPhases: HazardSimulationPhase[] = [
  {
    tickLabel: '09:00 AM',
    phaseName: 'Morning Dispatch Watch',
    disruptions: [
      { id: 'event-adyar-flood', kind: 'disruption', disruptionKind: 'Flood', severity: 'moderate', radiusMeters: 18000, name: 'Adyar River flood watch', location: 'Adyar basin, Chennai', status: 'Moderate alert', details: 'Waterlogging reported on low-lying approach roads · 8 delivery zones under monitoring', position: [12.9827, 80.2209] },
      { id: 'event-nagapattinam-cyclone', kind: 'disruption', disruptionKind: 'Cyclone watch', severity: 'moderate', radiusMeters: 32000, name: 'Coastal cyclone watch', location: 'Nagapattinam coast', status: 'Watch', details: 'Depression forming 40km offshore · Coastal linehaul operating with caution', position: [10.7656, 79.8428] },
      { id: 'event-erode-road', kind: 'disruption', disruptionKind: 'Road closure', severity: 'high', radiusMeters: 14000, name: 'NH 544 road closure', location: 'Perundurai, Erode district', status: 'Active diversion', details: 'Eastbound lane closure · Salem–Coimbatore route adding +4 hours', position: [11.2755, 77.5840] },
      { id: 'event-madurai-strike', kind: 'disruption', disruptionKind: 'Transport strike', severity: 'moderate', radiusMeters: 15000, name: 'Regional transport strike', location: 'Mattuthavani, Madurai', status: 'Monitoring', details: 'Local carrier union slowdown · Last-mile capacity reduced by 30%', position: [9.9399, 78.1432] },
    ],
    routeStatuses: {
      'route-west': { status: 'Active · +4h diversion', details: 'Primary western corridor · NH 544 Perundurai detour' },
      'route-south': { status: 'Active · On schedule', details: 'Southern trunk corridor · NH 38 clear' },
      'route-coast': { status: 'Weather watch', details: 'Coastal corridor · monitoring offshore cyclone watch' },
    },
  },
  {
    tickLabel: '10:30 AM',
    phaseName: 'Coastal Squall Advancing',
    disruptions: [
      { id: 'event-adyar-flood', kind: 'disruption', disruptionKind: 'Flood', severity: 'high', radiusMeters: 24000, name: 'Adyar & Velachery flash flood', location: 'South Chennai', status: 'High alert', details: 'Rising water levels blocking 11 last-mile lanes · Vans rerouted via Guindy', position: [12.9827, 80.2209] },
      { id: 'event-cuddalore-cyclone', kind: 'disruption', disruptionKind: 'Cyclone watch', severity: 'high', radiusMeters: 38000, name: 'Cyclone track moving north', location: 'Cuddalore offshore', status: 'High wind advisory', details: '65 km/h gusts moving north along coastal highway NH 32', position: [11.5500, 79.8200] },
      { id: 'event-vellore-rain', kind: 'disruption', disruptionKind: 'Heavy rain', severity: 'moderate', radiusMeters: 22000, name: 'NH 48 heavy rain band', location: 'Vellore – Ranipet', status: 'Slow transit', details: 'Reduced highway visibility slowing Chennai→Salem linehaul trucks', position: [12.9165, 79.1325] },
      { id: 'event-erode-road', kind: 'disruption', disruptionKind: 'Road closure', severity: 'high', radiusMeters: 14000, name: 'NH 544 culvert diversion', location: 'Perundurai, Erode', status: 'Active diversion', details: 'Detour still active · +3.5h transit buffer', position: [11.2755, 77.5840] },
    ],
    routeStatuses: {
      'route-west': { status: 'Delayed · Rain + Road closure', details: 'NH 48 Vellore rain & NH 544 Perundurai diversion' },
      'route-south': { status: 'Active · Minor slowdown', details: 'NH 38 operating normally' },
      'route-coast': { status: 'High alert · Cyclone track', details: 'Coastal corridor paused between Cuddalore & Nagapattinam' },
    },
  },
  {
    tickLabel: '12:00 PM',
    phaseName: 'Midday Peak Disruption',
    disruptions: [
      { id: 'event-kanchi-rain', kind: 'disruption', disruptionKind: 'Heavy rain', severity: 'high', radiusMeters: 26000, name: 'Kanchipuram storm cell', location: 'Kanchipuram – Sriperumbudur', status: 'Severe rain', details: 'Heavy downpour near industrial belt · Outbound hub dispatch delayed +2h', position: [12.8342, 79.7036] },
      { id: 'event-pondy-cyclone', kind: 'disruption', disruptionKind: 'Cyclone watch', severity: 'high', radiusMeters: 40000, name: 'Coastal cyclone landfall watch', location: 'Puducherry – Cuddalore', status: 'Red alert', details: 'Coastal feeder routes suspended for 4 hours until squall passes', position: [11.9139, 79.8145] },
      { id: 'event-trichy-road', kind: 'disruption', disruptionKind: 'Road closure', severity: 'moderate', radiusMeters: 15000, name: 'NH 38 bridge maintenance', location: 'Tiruchirappalli bypass', status: 'Single lane', details: 'Southbound freight diverted via Ring Road (+1.5h)', position: [10.7905, 78.7047] },
      { id: 'event-madurai-strike', kind: 'disruption', disruptionKind: 'Transport strike', severity: 'high', radiusMeters: 18000, name: 'Madurai hub picket', location: 'Mattuthavani, Madurai', status: 'Escalated', details: '3rd-party vans delayed at terminal gate · Priority courier reroute active', position: [9.9399, 78.1432] },
    ],
    routeStatuses: {
      'route-west': { status: 'Active · Rain slowdown', details: 'Sriperumbudur heavy rain · Perundurai reopening' },
      'route-south': { status: 'Delayed · NH 38 + Madurai', details: 'Trichy bypass single-lane & Madurai terminal delay' },
      'route-coast': { status: 'Suspended · Red alert', details: 'Puducherry–Cuddalore cyclone watch active' },
    },
  },
  {
    tickLabel: '01:30 PM',
    phaseName: 'Western Corridor Shift',
    disruptions: [
      { id: 'event-adyar-flood', kind: 'disruption', disruptionKind: 'Flood', severity: 'moderate', radiusMeters: 16000, name: 'Adyar drainage receding', location: 'Adyar, Chennai', status: 'Receding', details: 'Main arterial roads reopened · 3 low-lying pockets still waterlogged', position: [12.9827, 80.2209] },
      { id: 'event-coimbatore-rain', kind: 'disruption', disruptionKind: 'Heavy rain', severity: 'moderate', radiusMeters: 22000, name: 'Western Ghats heavy rain', location: 'Coimbatore – Tiruppur', status: 'Weather advisory', details: 'Afternoon monsoon showers slowing doorstep two-wheeler deliveries', position: [11.0168, 76.9558] },
      { id: 'event-salem-road', kind: 'disruption', disruptionKind: 'Road closure', severity: 'high', radiusMeters: 16000, name: 'Salem flyover accident block', location: 'Kondalampatti, Salem', status: 'Blocked', details: 'Traffic diverted onto service road · +2.5h linehaul delay', position: [11.6343, 78.1360] },
      { id: 'event-chennai-strike', kind: 'disruption', disruptionKind: 'Transport strike', severity: 'moderate', radiusMeters: 15000, name: 'Madhavaram dock slowdown', location: 'Chennai North Hub', status: 'Monitoring', details: 'Loading bay backlog clearing gradually', position: [13.1386, 80.2406] },
    ],
    routeStatuses: {
      'route-west': { status: 'Delayed · Salem block', details: 'Salem flyover diversion & Coimbatore rain' },
      'route-south': { status: 'Active · Recovering', details: 'NH 38 clearing smoothly' },
      'route-coast': { status: 'Active · Advisory', details: 'Cyclone system weakening offshore' },
    },
  },
  {
    tickLabel: '03:00 PM',
    phaseName: 'Afternoon Recovery & South Watch',
    disruptions: [
      { id: 'event-nagapattinam-cyclone', kind: 'disruption', disruptionKind: 'Cyclone watch', severity: 'low', radiusMeters: 24000, name: 'Offshore wind advisory', location: 'Nagapattinam – Karaikal', status: 'Downgraded', details: 'Wind speeds dropping below 35 km/h · Coastal trucks resuming', position: [10.7656, 79.8428] },
      { id: 'event-madurai-flood', kind: 'disruption', disruptionKind: 'Flood', severity: 'moderate', radiusMeters: 18000, name: 'Vaigai low-lying waterlogging', location: 'Madurai South', status: 'Moderate alert', details: 'Brief heavy runoff affecting Kappalur depot access road', position: [9.8901, 78.1121] },
      { id: 'event-krishnagiri-road', kind: 'disruption', disruptionKind: 'Road closure', severity: 'moderate', radiusMeters: 14000, name: 'NH 44 toll plaza lane work', location: 'Krishnagiri corridor', status: 'Minor diversion', details: '1 lane closed for resurfacing · +45m delay', position: [12.5186, 78.2137] },
    ],
    routeStatuses: {
      'route-west': { status: 'Active · On schedule', details: 'NH 544 & Salem clear' },
      'route-south': { status: 'Active · Madurai watch', details: 'Minor waterlogging near Kappalur depot' },
      'route-coast': { status: 'Active · Resuming', details: 'Coastal corridor reopened' },
    },
  },
]

export const deliveryMapMarkers: DeliveryMapMarker[] = [
  ...baseOperationalMarkers,
  ...hazardSimulationPhases[0].disruptions,
]

export const deliveryRoutes: DeliveryRoute[] = [
  { id: 'route-west', name: 'Chennai → Salem → Coimbatore', status: 'Active · 1 delay', details: 'Primary western corridor · NH 48 / NH 544', positions: [[13.1486, 80.2306], [12.9165, 79.1325], [11.6643, 78.1460], [11.2755, 77.5840], [11.0582, 77.0867], [11.0183, 76.9674]] },
  { id: 'route-south', name: 'Chennai → Tiruchirappalli → Madurai', status: 'Active · On schedule', details: 'Southern trunk corridor · NH 38', positions: [[13.1486, 80.2306], [11.9570, 79.7737], [10.7905, 78.7047], [9.8601, 78.0821], [9.9366, 78.1378]] },
  { id: 'route-coast', name: 'Chennai → Cuddalore → Nagapattinam', status: 'Weather watch', details: 'Coastal corridor · monitoring rain and wind conditions', positions: [[13.1486, 80.2306], [12.0000, 79.8500], [11.7480, 79.7714], [10.7656, 79.8428]] },
]
