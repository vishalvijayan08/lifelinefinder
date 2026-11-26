import { lazy, Suspense, useMemo, useState } from 'react'
import { MapPin, LocateFixed, MapPinned, Search, SlidersHorizontal, UsersRound, List, Map } from 'lucide-react'
import DonorCard from './DonorCard.jsx'
import { BLOOD_GROUPS, getCompatibleDonorTypes, haversineDistanceKm } from '../utils/distance.js'
import { getDonorEligibility } from '../utils/eligibility.js'

const LocationPickerMap = lazy(() => import('./LocationPickerMap.jsx'))
const DonorMapView = lazy(() => import('./DonorMapView.jsx'))

export default function DonorSearch({ donors, loading, error, onRetry }) {
  const [bloodGroup, setBloodGroup] = useState('')
  const [compatible, setCompatible] = useState(false)
  const [city, setCity] = useState('')
  const [nearby, setNearby] = useState(false)
  const [coordinates, setCoordinates] = useState(null)
  const [locationError, setLocationError] = useState('')
  const [locationState, setLocationState] = useState('idle')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [eligibleOnly, setEligibleOnly] = useState(true)
  const [radius, setRadius] = useState('any')
  const [view, setView] = useState('list')

  function confirmSearchArea(location) {
    setCoordinates({ latitude: location.latitude, longitude: location.longitude })
    setNearby(true)
    setLocationState('success')
    setLocationError('')
    setPickerOpen(false)
  }

  function updateMapSearchArea(position) {
    setCoordinates({ latitude: position[0], longitude: position[1] })
    setNearby(true)
    setLocationState('success')
    setLocationError('')
  }

  function toggleNearby() {
    if (nearby) { setNearby(false); setCoordinates(null); setLocationError(''); setLocationState('idle'); return }
    setNearby(true)
    setLocationError('')
    if (!navigator.geolocation) { setLocationState('unsupported'); setLocationError('This browser cannot detect location. Use the city or district filter, or try another browser.'); return }
    setLocationState('loading')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setCoordinates({ latitude: coords.latitude, longitude: coords.longitude }); setLocationState('success'); setLocationError('') },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) setLocationError('Location permission was denied. Allow it in browser settings or use the city/district filter.')
        else if (error.code === error.POSITION_UNAVAILABLE) setLocationError('Your device could not determine a position. Check location services or use the city/district filter.')
        else if (error.code === error.TIMEOUT) setLocationError('Location lookup timed out. Try again or use the city/district filter.')
        else setLocationError('Location could not be detected. Try again or use the city/district filter.')
        setLocationState('error')
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  const results = useMemo(() => {
    const accepted = compatible ? getCompatibleDonorTypes(bloodGroup) : [bloodGroup]
    const filtered = donors.filter((donor) => {
      const eligibility = getDonorEligibility(donor.lastDonatedDate)
      return (!eligibleOnly || (donor.available && eligibility.eligible)) && (!bloodGroup || accepted.includes(donor.bloodGroup)) && (!city || donor.city.toLowerCase().includes(city.trim().toLowerCase()))
    })
    const entries = filtered.map((donor) => ({ donor, distance: nearby && coordinates ? haversineDistanceKm(coordinates, donor) : null }))
    const maxDistance = radius === 'any' ? null : Number(radius)
    const withinRadius = maxDistance == null ? entries : entries.filter((entry) => entry.distance != null && entry.distance <= maxDistance)
    return nearby && coordinates ? withinRadius.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)) : withinRadius
  }, [donors, bloodGroup, compatible, city, nearby, coordinates, eligibleOnly, radius])

  return <section className="search-panel"><div className="section-kicker"><span className="kicker-icon"><Search size={15} /></span> Find your match</div><div className="search-heading"><div><h2>Donors near you</h2><p>Connect with generous people in your community.</p></div><span className="result-count"><UsersRound size={15} />{results.length} {results.length === 1 ? 'donor' : 'donors'}</span></div>
    <div className="filters"><label className="filter-field blood-filter"><span>Blood group</span><select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}><option value="">All blood groups</option>{BLOOD_GROUPS.map((group) => <option key={group}>{group}</option>)}</select></label><label className="filter-field city-filter"><span>City or district</span><div className="input-with-icon"><Search size={16} /><input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Search a location" /></div></label><button type="button" className={nearby ? 'sort-button selected' : 'sort-button'} onClick={toggleNearby} disabled={locationState === 'loading'}><LocateFixed size={16} />{locationState === 'loading' ? 'Finding location…' : nearby ? 'Nearest first · clear' : 'Use my current location'}</button></div>
    <label className="compatible-toggle"><input type="checkbox" checked={compatible} onChange={(e) => setCompatible(e.target.checked)} disabled={!bloodGroup} /><span className="check-ui" /><span>Include compatible blood types</span><span className="info-tip" title="Compatibility is based on red blood cell transfusion types. Confirm with a medical professional.">i</span></label>
    <div className="donor-search-options"><label className="compatible-toggle eligible-toggle"><input type="checkbox" checked={eligibleOnly} onChange={(event) => setEligibleOnly(event.target.checked)} /><span className="check-ui" /><span>Eligible &amp; Available Only</span><span className="info-tip" title="Hides unavailable donors and donors within the 90-day recovery period.">i</span></label>{nearby && coordinates && <label className="radius-filter"><span>Distance radius</span><select value={radius} onChange={(event) => setRadius(event.target.value)}><option value="5">5 km</option><option value="10">10 km</option><option value="25">25 km</option><option value="50">50 km</option><option value="any">Any distance</option></select></label>}</div>
    <div className="search-location"><p className={locationState === 'success' ? 'geo-message ok' : 'geo-message warn'} role="status">{locationState === 'success' ? 'Search area set. Donors with location details are sorted by distance.' : locationError || 'Use your current location or choose a search area on the map.'}</p><button type="button" className="map-search-area-button" onClick={() => setPickerOpen(true)}><MapPinned size={15} />Pick search area on map</button></div>
    <div className="results-toolbar"><span>Matching donors</span><div className="view-toggle" role="group" aria-label="Donor results view"><button type="button" className={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={15} />List</button><button type="button" className={view === 'map' ? 'active' : ''} aria-pressed={view === 'map'} onClick={() => setView('map')}><Map size={15} />Map</button></div></div>
    <div className="donor-list" aria-live="polite">{loading ? <div className="state-box"><span className="loading-spinner" /><strong>Finding donors</strong><span>Loading your local donor community…</span></div> : error ? <div className="state-box error-state"><strong>Donors couldn’t load</strong><span>{error}</span><button type="button" className="text-button" onClick={onRetry}>Try again</button></div> : results.length ? view === 'map' ? <Suspense fallback={<div className="state-box"><span className="loading-spinner" /><strong>Loading donor map</strong></div>}><DonorMapView entries={results} searchCoordinates={nearby ? coordinates : null} onSearchAreaChange={updateMapSearchArea} /></Suspense> : results.map(({ donor, distance }) => <DonorCard key={donor.id} donor={donor} distance={distance} />) : <div className="state-box"><div className="empty-icon"><MapPin size={20} /></div><strong>No matching donors found</strong><span>Try another blood group or broaden your location search.</span><button type="button" className="text-button" onClick={() => { setBloodGroup(''); setCompatible(false); setCity(''); setRadius('any') }}><SlidersHorizontal size={14} />Clear filters</button></div>}</div>
    <p className="medical-note">Always confirm donor eligibility and compatibility with a qualified healthcare professional.</p>
    {pickerOpen && <Suspense fallback={<div className="map-loading-overlay" role="status">Loading map…</div>}><LocationPickerMap initialPosition={coordinates} onConfirm={confirmSearchArea} onCancel={() => setPickerOpen(false)} /></Suspense>}
  </section>
}
