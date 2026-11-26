import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Check, LoaderCircle, MapPin, Search, X } from 'lucide-react'
import { reverseNominatim, searchNominatimPlace } from '../utils/nominatim.js'
import CurrentLocationControl from './CurrentLocationControl.jsx'

const DEFAULT_CENTER = [10.8505, 76.2711]

function MapViewport({ position }) {
  const map = useMap()
  const previous = useRef(position)
  useEffect(() => {
    if (position && previous.current !== position) map.flyTo(position, Math.max(map.getZoom(), 13), { duration: 0.5 })
    previous.current = position
  }, [map, position])
  return null
}

function MapClickHandler({ onSelect }) {
  useMapEvents({ click(event) { onSelect([event.latlng.lat, event.latlng.lng]) } })
  return null
}

export default function LocationPickerMap({ initialPosition, initialPlaceName = '', onConfirm, onCancel }) {
  const initial = initialPosition?.latitude != null && initialPosition?.longitude != null
    ? [initialPosition.latitude, initialPosition.longitude]
    : DEFAULT_CENTER
  const [position, setPosition] = useState(initial)
  const [positionChosen, setPositionChosen] = useState(Boolean(initialPosition?.latitude != null && initialPosition?.longitude != null))
  const [placeName, setPlaceName] = useState(initialPlaceName)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [geocoding, setGeocoding] = useState(false)
  const [searchMessage, setSearchMessage] = useState('')
  const debounceRef = useRef(null)
  const requestIdRef = useRef(0)

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.clearTimeout(debounceRef.current); document.body.style.overflow = previousOverflow }
  }, [])

  function selectPosition(nextPosition) {
    const requestId = ++requestIdRef.current
    setPosition(nextPosition)
    setPositionChosen(true)
    setPlaceName('')
    setGeocoding(true)
    window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(async () => {
      try {
        const name = await reverseNominatim(nextPosition[0], nextPosition[1])
        if (requestId === requestIdRef.current) setPlaceName(name)
      } catch (lookupError) {
        console.warn('Reverse geocoding failed', lookupError)
        if (requestId === requestIdRef.current) setPlaceName('')
      } finally { if (requestId === requestIdRef.current) setGeocoding(false) }
    }, 700)
  }

  async function searchPlace(event) {
    event.preventDefault()
    const term = query.trim()
    if (!term) { setSearchMessage('Enter a town, city, or place to search.'); return }
    const requestId = ++requestIdRef.current
    window.clearTimeout(debounceRef.current)
    setGeocoding(false)
    setSearching(true); setSearchMessage('')
    try {
      const result = await searchNominatimPlace(term)
      if (requestId === requestIdRef.current) {
        setPosition([result.latitude, result.longitude])
        setPositionChosen(true)
        setPlaceName(result.placeName)
        setSearchMessage(`Map moved to ${result.placeName}.`)
      }
    } catch (lookupError) {
      if (requestId === requestIdRef.current) setSearchMessage(lookupError.message || 'Could not search for that place.')
    } finally { setSearching(false) }
  }

  function confirm() {
    if (!position || !positionChosen) return
    onConfirm({ latitude: position[0], longitude: position[1], city: placeName || '' })
  }

  const mapCenter = position || DEFAULT_CENTER
  return createPortal(<div className="map-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
    <section className="map-modal" role="dialog" aria-modal="true" aria-labelledby="map-picker-title">
      <header className="map-modal-header"><div><span className="section-overline">OPENSTREETMAP</span><h2 id="map-picker-title">Choose a location</h2><p>Search for a place, or click and drag the pin to adjust it.</p></div><button type="button" className="map-close" aria-label="Close map" onClick={onCancel}><X size={19} /></button></header>
      <form className="map-search-form" onSubmit={searchPlace}><label className="map-search-input"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a town, city, or place" aria-label="Search map place" /></label><button type="submit" disabled={searching}>{searching ? <LoaderCircle className="spin" size={16} /> : <Search size={16} />}{searching ? 'Searching' : 'Search'}</button></form>
      {searchMessage && <p className="map-feedback" role="status">{searchMessage}</p>}
      <div className="location-map"><MapContainer center={mapCenter} zoom={position ? 13 : 6} scrollWheelZoom className="leaflet-map">
        <MapViewport position={position} /><MapClickHandler onSelect={selectPosition} /><CurrentLocationControl onLocationSelected={selectPosition} allowMapClickToAdjust={false} geocodeSelection={false} />
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {position && <Marker position={position} draggable eventHandlers={{ dragend(event) { const point = event.target.getLatLng(); selectPosition([point.lat, point.lng]) } }} />}
      </MapContainer></div>
      <div className="map-selected-place" role="status"><span className="map-pin-icon"><MapPin size={17} /></span><span>{position ? geocoding ? 'Finding nearby place…' : placeName || 'Pinned location' : 'No location selected yet'}<small>{position ? 'Location pin selected' : 'Click the map or search for a place'}</small></span>{geocoding && <LoaderCircle className="spin" size={15} />}</div>
      <footer className="map-modal-footer"><button type="button" className="map-cancel" onClick={onCancel}>Cancel</button><button type="button" className="map-confirm" disabled={!positionChosen} onClick={confirm}><Check size={16} />Confirm location</button></footer>
      <p className="map-attribution-note">Map data © OpenStreetMap contributors. Place search and reverse geocoding use OpenStreetMap Nominatim.</p>
    </section>
  </div>, document.body)
}
