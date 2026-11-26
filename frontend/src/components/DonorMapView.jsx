import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet'
import CurrentLocationControl from './CurrentLocationControl.jsx'
import L from '../utils/leafletSetup.js'
import { formatContactLinks } from '../utils/distance.js'
import { getDonorEligibility } from '../utils/eligibility.js'
import { MessageCircle, Phone } from 'lucide-react'

const DEFAULT_CENTER = [10.8505, 76.2711]

function privacyOffset(donor) {
  if (donor.latitude == null || donor.longitude == null) return null
  const latitude = Number(donor.latitude)
  const longitude = Number(donor.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  const seed = [...String(donor.id)].reduce((total, character) => total + character.charCodeAt(0), 0)
  const angle = (seed % 360) * Math.PI / 180
  const distanceKm = 0.15
  return [latitude + (Math.cos(angle) * distanceKm / 111.32), longitude + (Math.sin(angle) * distanceKm / (111.32 * Math.max(.15, Math.cos(latitude * Math.PI / 180))))]
}

function markerIcon(kind) {
  return L.divIcon({ className: `donor-map-icon ${kind}`, html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] })
}

export default function DonorMapView({ entries, searchCoordinates, onSearchAreaChange }) {
  const mapped = entries.map(({ donor, distance }) => ({ donor, distance, position: privacyOffset(donor) })).filter((entry) => entry.position)
  const center = searchCoordinates ? [searchCoordinates.latitude, searchCoordinates.longitude] : mapped[0]?.position || DEFAULT_CENTER
  return <div className="donor-results-map"><MapContainer center={center} zoom={searchCoordinates ? 11 : 7} scrollWheelZoom className="leaflet-map">
    <CurrentLocationControl initialPosition={searchCoordinates} onLocationSelected={onSearchAreaChange} />
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    {mapped.map(({ donor, distance, position }) => {
      const links = formatContactLinks(donor)
      const eligibility = getDonorEligibility(donor.lastDonatedDate)
      const ready = donor.available && eligibility.eligible
      return <Marker key={donor.id} position={position} icon={markerIcon(ready ? 'ready' : 'not-ready')}><Popup><div className="donor-map-popup"><strong>{donor.fullName}</strong><span>{donor.bloodGroup} · {donor.city || 'City unavailable'}</span>{distance != null && <small>{distance.toFixed(1)} km away</small>}<div className="donor-map-popup-actions">{links.digits && <><a href={links.callUrl}><Phone size={13} />Call</a><a href={links.whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} />WhatsApp</a></>}</div></div></Popup></Marker>
    })}
  </MapContainer>{mapped.length === 0 && <div className="donor-map-empty-overlay">No matching donors have a saved map location.</div>}<div className="map-legend"><span><i className="ready-dot" />Eligible & available</span><span><i className="not-ready-dot" />Unavailable / recovery</span>{searchCoordinates && <span><i className="seeker-dot" />Search area</span>}</div><p className="map-privacy-note">Donor pins are offset from saved locations for privacy. © OpenStreetMap contributors.</p></div>
}
