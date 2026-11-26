import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Circle, Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import { Crosshair, LoaderCircle } from 'lucide-react'
import L from '../utils/leafletSetup.js'
import { reverseNominatim } from '../utils/nominatim.js'

const currentLocationIcon = L.divIcon({
  className: 'current-location-marker',
  html: '<span></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

function formatAccuracy(accuracy) {
  if (!Number.isFinite(accuracy)) return 'unknown accuracy'
  return accuracy >= 1000 ? `±${(accuracy / 1000).toFixed(1)} km` : `±${Math.round(accuracy)} m`
}

function locationErrorMessage(error) {
  if (error.code === error.PERMISSION_DENIED) {
    return 'Location access was denied. Allow location permission in your browser settings and try again.'
  }
  if (error.code === error.POSITION_UNAVAILABLE) {
    return 'Your location is unavailable. Check location services or try again outdoors.'
  }
  if (error.code === error.TIMEOUT) {
    return 'Location lookup timed out. Try again.'
  }
  return 'Could not get your location. Check browser permissions and try again.'
}

function MapClickAdjuster({ enabled, onAdjust }) {
  useMapEvents({
    click(event) {
      if (enabled) onAdjust([event.latlng.lat, event.latlng.lng])
    },
  })
  return null
}

export default function CurrentLocationControl({
  initialPosition,
  onLocationSelected,
  allowMapClickToAdjust = true,
  geocodeSelection = true,
}) {
  const map = useMap()
  const [locating, setLocating] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [currentLocation, setCurrentLocation] = useState(() => initialPosition
    ? { position: [initialPosition.latitude, initialPosition.longitude], accuracy: null, source: 'manual' }
    : null)
  const feedbackTimeout = useRef(null)
  const watchId = useRef(null)
  const watchTimeout = useRef(null)
  const locatingRef = useRef(false)
  const bestReading = useRef(null)

  useEffect(() => {
    if (initialPosition?.latitude == null || initialPosition?.longitude == null) return
    setCurrentLocation((previous) => {
      if (previous?.position[0] === initialPosition.latitude && previous?.position[1] === initialPosition.longitude) return previous
      return { position: [initialPosition.latitude, initialPosition.longitude], accuracy: null, source: 'manual' }
    })
  }, [initialPosition?.latitude, initialPosition?.longitude])

  useEffect(() => () => {
    window.clearTimeout(feedbackTimeout.current)
    window.clearTimeout(watchTimeout.current)
    if (watchId.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current)
    locatingRef.current = false
  }, [])

  function showFeedback(message) {
    setFeedback(message)
    window.clearTimeout(feedbackTimeout.current)
    feedbackTimeout.current = window.setTimeout(() => setFeedback(''), 7000)
  }

  function stopWatching() {
    window.clearTimeout(watchTimeout.current)
    watchTimeout.current = null
    if (watchId.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId.current)
    watchId.current = null
  }

  function finishLocationFix(reading) {
    if (!locatingRef.current) return
    locatingRef.current = false
    stopWatching()
    setLocating(false)
    if (!reading) {
      showFeedback('No GPS reading arrived. Try again or drag the pin / tap the map to choose manually.')
      return
    }

    const { position, accuracy } = reading
    setCurrentLocation({ position, accuracy, source: 'gps' })
    map.flyTo(position, 15, { animate: true, duration: 0.9 })
    onLocationSelected?.(position)
    if (accuracy > 500) {
      showFeedback(`Approximate network location (${formatAccuracy(accuracy)}) — drag the pin or tap the map to adjust.`)
    } else {
      showFeedback(`Best GPS reading: ${formatAccuracy(accuracy)}.`)
    }

    if (geocodeSelection) {
      reverseNominatim(position[0], position[1])
        .then((place) => showFeedback(`${place || 'Location found'} · ${formatAccuracy(accuracy)}.`))
        .catch(() => {})
    }
  }

  function selectManually(position) {
    if (locatingRef.current) {
      locatingRef.current = false
      stopWatching()
      setLocating(false)
    }
    setCurrentLocation({ position, accuracy: null, source: 'manual' })
    onLocationSelected?.(position)
    if (geocodeSelection) {
      reverseNominatim(position[0], position[1])
        .then((place) => showFeedback(place ? `Pin moved to ${place}.` : 'Pin position updated.'))
        .catch(() => showFeedback('Pin position updated.'))
    }
  }

  function locateMe() {
    if (!navigator.geolocation) {
      showFeedback('This browser does not support location services.')
      return
    }

    stopWatching()
    bestReading.current = null
    locatingRef.current = true
    setLocating(true)
    setFeedback('Improving GPS accuracy…')
    try {
      watchId.current = navigator.geolocation.watchPosition(
        ({ coords }) => {
          if (!locatingRef.current || !Number.isFinite(coords.accuracy)) return
          if (!bestReading.current || coords.accuracy < bestReading.current.accuracy) {
            bestReading.current = {
              position: [coords.latitude, coords.longitude],
              accuracy: coords.accuracy,
            }
          }
          if (bestReading.current.accuracy <= 100) finishLocationFix(bestReading.current)
        },
        (error) => {
          if (bestReading.current) finishLocationFix(bestReading.current)
          else {
            locatingRef.current = false
            stopWatching()
            setLocating(false)
            showFeedback(locationErrorMessage(error))
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
      )
      watchTimeout.current = window.setTimeout(() => finishLocationFix(bestReading.current), 5000)
    } catch (error) {
      locatingRef.current = false
      stopWatching()
      setLocating(false)
      showFeedback(error?.message || 'Could not start location services. Try again or adjust the pin manually.')
    }
  }

  return <>
    <MapClickAdjuster enabled={allowMapClickToAdjust} onAdjust={selectManually} />
    {currentLocation && <>
      {currentLocation.accuracy != null && <Circle center={currentLocation.position} radius={Math.max(5, currentLocation.accuracy)} pathOptions={{ color: '#2784e7', fillColor: '#4a9bfa', fillOpacity: 0.12, weight: 1.5 }} />}
      <Marker
        position={currentLocation.position}
        icon={currentLocationIcon}
        draggable
        zIndexOffset={1000}
        eventHandlers={{ dragend(event) {
          const point = event.target.getLatLng()
          selectManually([point.lat, point.lng])
        } }}
      >
        <Popup>
          <strong>{currentLocation.source === 'gps' ? 'You are here' : 'Selected location'}</strong>
          <br />{currentLocation.accuracy != null ? `GPS accuracy ${formatAccuracy(currentLocation.accuracy)}` : 'Manually adjusted pin'}
        </Popup>
      </Marker>
    </>}
    {createPortal(<div className="current-location-control" onClick={(event) => event.stopPropagation()}>
      {feedback && <div className={`current-location-feedback ${currentLocation?.accuracy > 500 ? 'approximate' : ''}`} role="status">{feedback}</div>}
      <button type="button" aria-label="My Current Location" title="My Current Location" disabled={locating} onClick={locateMe}>
        {locating ? <LoaderCircle className="spin" size={17} /> : <Crosshair size={17} />}
        <span>{locating ? 'Improving…' : 'My Location'}</span>
      </button>
    </div>, map.getContainer())}
  </>
}
