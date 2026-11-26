import { lazy, Suspense, useState } from 'react'
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore'
import { AlertCircle, CheckCircle2, Crosshair, HeartHandshake, LoaderCircle, MapPin, MapPinned } from 'lucide-react'
import { BLOOD_GROUPS } from '../utils/distance'
import { reverseNominatim } from '../utils/nominatim.js'
import { createPinSalt, hashDonorPin } from '../utils/pin.js'
import { requestNotificationPermissionAndToken } from '../firebase/config.js'

const LocationPickerMap = lazy(() => import('./LocationPickerMap.jsx'))

const initialForm = { fullName: '', bloodGroup: '', countryCode: '+91', phone: '', city: '', available: true, lastDonatedDate: '' }

export default function DonorForm({ db, onSaved }) {
  const [form, setForm] = useState(initialForm)
  const [coordinates, setCoordinates] = useState({ latitude: null, longitude: null })
  const [geoState, setGeoState] = useState('idle')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState(null)
  const [phoneError, setPhoneError] = useState('')
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState('')
  const [pinnedPlace, setPinnedPlace] = useState('')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [pushToken, setPushToken] = useState('')
  const [pushBusy, setPushBusy] = useState(false)
  const [pushMessage, setPushMessage] = useState('')
  async function togglePush(enabled) {
    setPushMessage('')
    if (!enabled) { setPushEnabled(false); setPushToken(''); return }
    setPushBusy(true)
    try {
      const token = await requestNotificationPermissionAndToken()
      setPushToken(token); setPushEnabled(true); setPushMessage('Emergency push alerts are enabled on this browser.')
    } catch (error) {
      setPushEnabled(false); setPushToken(''); setPushMessage(error.message || 'Could not enable push alerts. You can still register without them.')
    } finally { setPushBusy(false) }
  }
  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (key === 'city' && coordinates.latitude != null) setPinnedPlace(value)
  }

  function detectLocation() {
    if (!navigator.geolocation) { setGeoState('unsupported'); return }
    setGeoState('loading')
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const picked = { latitude: coords.latitude, longitude: coords.longitude }
        setCoordinates(picked); setGeoState('reverse-geocoding'); setPinnedPlace('')
        try {
          const locality = await reverseNominatim(coords.latitude, coords.longitude)
          if (locality) { update('city', locality); setPinnedPlace(locality) }
          else setPinnedPlace('Location pinned')
        } catch (error) {
          console.warn('Unable to find the detected location name', error)
          setPinnedPlace('Location pinned')
        } finally { setGeoState('success') }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) setGeoState('denied')
        else if (error.code === error.POSITION_UNAVAILABLE) setGeoState('unavailable')
        else if (error.code === error.TIMEOUT) setGeoState('timeout')
        else setGeoState('error')
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  function confirmMapLocation(location) {
    setCoordinates({ latitude: location.latitude, longitude: location.longitude })
    setForm((current) => ({ ...current, city: location.city || current.city }))
    setPinnedPlace(location.city || 'Location pinned')
    setGeoState('success')
    setPickerOpen(false)
  }

  async function submit(event) {
    event.preventDefault(); setMessage(null)
    if (!/^\d{10}$/.test(form.phone)) { setPhoneError('Enter exactly 10 digits for the phone number.'); return }
    setPhoneError('')
    if (!/^\d{4}$/.test(pin)) { setPinError('Enter a 4-digit PIN to manage your donor status.'); return }
    setPinError('')
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    if (form.lastDonatedDate && form.lastDonatedDate > today) { setMessage({ type: 'error', text: 'Last donation date cannot be in the future.' }); return }
    if (!db) { setMessage({ type: 'error', text: 'Firebase is not configured. Check frontend/.env and restart the app.' }); return }
    if ((coordinates.latitude == null) !== (coordinates.longitude == null) || (coordinates.latitude != null && (Math.abs(coordinates.latitude) > 90 || Math.abs(coordinates.longitude) > 180))) {
      setMessage({ type: 'error', text: 'Enter both valid coordinates, or leave both blank.' }); return
    }
    setSaving(true)
    try {
      const existingDonors = await getDocs(query(collection(db, 'Donors'), where('phone', '==', form.phone)))
      const duplicatePhone = existingDonors.docs.some((donorDoc) => {
        const existing = donorDoc.data()
        const existingCountryCode = String(existing.countryCode || '+91').replace(/\s/g, '')
        return existingCountryCode === form.countryCode
      })
      if (duplicatePhone) {
        setPhoneError('This phone number is already registered. Use Update My Status to manage your donor profile.')
        return
      }
      const pinSalt = createPinSalt()
      const pinHash = await hashDonorPin(pinSalt, pin)
      await addDoc(collection(db, 'Donors'), { ...form, phone: form.phone, pinSalt, pinHash, fcmToken: pushEnabled ? pushToken : '', lastDonatedDate: form.lastDonatedDate || '', ...coordinates, createdAt: serverTimestamp() })
      setMessage({ type: 'success', text: 'You’re registered. Thank you for being someone’s lifeline.' })
      setForm(initialForm); setPin(''); setPhoneError(''); setPinError(''); setCoordinates({ latitude: null, longitude: null }); setGeoState('idle'); setPinnedPlace(''); setPushEnabled(false); setPushToken(''); onSaved?.()
    } catch (error) {
      console.error('Unable to register donor', error)
      setMessage({ type: 'error', text: error.code === 'permission-denied' ? 'Firestore denied this request. Review your Firestore security rules.' : 'We couldn’t save your details. Check your connection and try again.' })
    } finally { setSaving(false) }
  }

  const geoMessages = {
    success: coordinates.latitude != null && coordinates.longitude != null ? `Location pinned: ${pinnedPlace || form.city || 'Selected place'} ✓` : '',
    'reverse-geocoding': 'Location detected. Finding the city or district…',
    denied: 'Location permission was denied. Allow location access in browser settings, or choose a place on the map or enter your city.',
    unavailable: 'Your device could not determine a position. Check network/location services, or choose a place on the map.',
    timeout: 'Location lookup timed out. Try again near a window, choose a place on the map, or enter your city.',
    unsupported: 'This browser does not support location detection. Choose a place on the map or enter your city.',
    error: 'Location could not be detected. Check browser permissions, then try again or choose a place on the map.',
  }
  return <section className="form-panel"><div className="section-kicker"><HeartHandshake size={16} /> Become a donor</div><h2>Your one small act can save a life.</h2><p className="section-intro">Join your local donor community. Your details help people nearby reach you when it matters.</p>
    {message && <div className={`notice ${message.type}`} role="status">{message.type === 'success' ? <CheckCircle2 size={19} /> : <AlertCircle size={19} />}{message.text}</div>}
    <form onSubmit={submit} className="donor-form">
      <label>Full name<input required minLength="2" maxLength="100" autoComplete="name" value={form.fullName} onChange={(e) => update('fullName', e.target.value)} placeholder="e.g. Alex Morgan" /></label>
      <div className="form-row"><label>Blood group<select required value={form.bloodGroup} onChange={(e) => update('bloodGroup', e.target.value)}><option value="" disabled>Select blood type</option>{BLOOD_GROUPS.map((group) => <option key={group}>{group}</option>)}</select></label><label>Phone number<div className="phone-input"><select aria-label="Country calling code" value={form.countryCode} onChange={(e) => { update('countryCode', e.target.value); setPhoneError('') }}>{[['+91','India'],['+1','United States / Canada'],['+44','United Kingdom'],['+971','United Arab Emirates'],['+966','Saudi Arabia'],['+61','Australia'],['+65','Singapore'],['+27','South Africa']].map(([code, country]) => <option key={code} value={code}>{code} {country}</option>)}</select><input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} autoComplete="tel-national" value={form.phone} onChange={(e) => { update('phone', e.target.value.replace(/\D/g, '').slice(0, 10)); if (e.target.value.replace(/\D/g, '').length === 10) setPhoneError('') }} onInvalid={() => setPhoneError('Enter exactly 10 digits for the phone number.')} onBlur={() => form.phone.length !== 10 && setPhoneError('Enter exactly 10 digits for the phone number.')} placeholder="9876543210" /></div>{phoneError && <span className="field-error" role="alert">{phoneError}</span>}</label></div>
      <label>City or district<input required maxLength="100" autoComplete="address-level2" value={form.city} onChange={(e) => update('city', e.target.value)} placeholder="Where are you based?" /></label>
      <div className="location-control location-actions"><div><strong><MapPin size={16} /> Add your location</strong><span>Used to find the closest donors</span></div><div className="location-action-buttons"><button type="button" className="location-button" disabled={geoState === 'loading' || geoState === 'reverse-geocoding'} onClick={detectLocation}>{geoState === 'loading' || geoState === 'reverse-geocoding' ? <LoaderCircle className="spin" size={15} /> : <Crosshair size={15} />}Detect My Location</button><button type="button" className="location-button map-open-button" onClick={() => setPickerOpen(true)}><MapPinned size={15} />Choose from Map</button></div></div>
      {geoMessages[geoState] && <p className={`geo-message ${geoState === 'success' ? 'ok' : 'warn'}`} role="status">{geoMessages[geoState]}</p>}
      <div className="form-row donor-security-row"><label>Last donation date (optional)<input type="date" max={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)} value={form.lastDonatedDate || ''} onChange={(event) => update('lastDonatedDate', event.target.value)} /></label><label>4-digit status PIN<input required type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="new-password" value={pin} onChange={(event) => { const value = event.target.value.replace(/\D/g, '').slice(0, 4); setPin(value); if (value.length === 4) setPinError('') }} onInvalid={() => setPinError('Enter a 4-digit PIN to manage your donor status.')} placeholder="Choose a PIN" />{pinError && <span className="field-error" role="alert">{pinError}</span>}<small>Used to verify you when updating your donor status.</small></label></div>
      <label className="availability-toggle"><input type="checkbox" checked={pushEnabled} disabled={pushBusy} onChange={(event) => togglePush(event.target.checked)} /><span className="toggle-ui" /><span><strong>Enable Emergency SOS Push Alerts</strong><small>{pushBusy ? 'Requesting notification permission…' : 'Receive matching urgent blood requests in this browser. This is optional.'}</small></span></label>
      {pushMessage && <p className={`geo-message ${pushEnabled ? 'ok' : 'warn'}`} role="status">{pushMessage}</p>}
      <label className="availability-toggle"><input type="checkbox" checked={form.available} onChange={(e) => update('available', e.target.checked)} /><span className="toggle-ui" /><span><strong>Available to donate</strong><small>You can change your availability at any time by registering again.</small></span></label>
      <button className="submit-button" type="submit" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={18} />Saving your details…</> : <><HeartHandshake size={18} />Register as a donor</>}</button>
      <p className="privacy-note">People seeking donors can see your name, blood group, city, availability, and phone number. Precise coordinates are stored with your record; location searches are sent to OpenStreetMap Nominatim to resolve place names.</p>
    </form>
    {pickerOpen && <Suspense fallback={<div className="map-loading-overlay" role="status"><LoaderCircle className="spin" size={20} />Loading map…</div>}><LocationPickerMap initialPosition={coordinates} initialPlaceName={pinnedPlace} onConfirm={confirmMapLocation} onCancel={() => setPickerOpen(false)} /></Suspense>}
  </section>
}
