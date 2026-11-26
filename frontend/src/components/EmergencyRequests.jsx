import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { addDoc, collection, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { AlertCircle, Check, CheckCircle2, Copy, HeartPulse, LoaderCircle, MapPin, MessageCircle, Phone, Share2 } from 'lucide-react'
import { BLOOD_GROUPS, formatFullPhone } from '../utils/distance.js'

const LocationPickerMap = lazy(() => import('./LocationPickerMap.jsx'))
const URGENCY = ['Critical - Within 2 Hours', 'Urgent - Today', 'Scheduled']
const urgencyRank = new Map(URGENCY.map((value, index) => [value, index]))
const blankRequest = { patientName: '', bloodGroup: '', unitsNeeded: '1', hospitalName: '', city: '', countryCode: '+91', phone: '', urgency: URGENCY[1] }

function requestDate(value) {
  if (!value) return 'Just posted'
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? 'Just posted' : date.toLocaleString()
}

function requestShareText(request) {
  return [
    '🩸 URGENT BLOOD REQUEST — LifelineFinder',
    `Blood group: ${request.bloodGroup}`,
    `Units needed: ${request.unitsNeeded}`,
    `Hospital: ${request.hospitalName}, ${request.city}`,
    `Urgency: ${request.urgency}`,
    `Contact: ${formatFullPhone(request)}`,
    `Patient / bystander: ${request.patientName}`,
    `Respond: ${window.location.origin}`,
  ].join('\n')
}

export default function EmergencyRequests({ db }) {
  const [form, setForm] = useState(blankRequest)
  const [coordinates, setCoordinates] = useState({ latitude: null, longitude: null })
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const [saving, setSaving] = useState(false)
  const [phoneError, setPhoneError] = useState('')
  const [notice, setNotice] = useState(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [mapPlace, setMapPlace] = useState('')

  useEffect(() => {
    if (!db) { setLoading(false); setFeedError('Firebase is not configured.'); return }
    return onSnapshot(collection(db, 'BloodRequests'), (snapshot) => {
      setRequests(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
      setLoading(false); setFeedError('')
    }, (error) => {
      setLoading(false)
      setFeedError(error.code === 'permission-denied' ? 'Firestore rules denied access to BloodRequests.' : 'Could not load emergency requests.')
    })
  }, [db])

  const activeRequests = useMemo(() => requests.filter((request) => !request.fulfilled && request.status !== 'fulfilled').sort((a, b) => {
    const urgencyDifference = (urgencyRank.get(a.urgency) ?? 3) - (urgencyRank.get(b.urgency) ?? 3)
    if (urgencyDifference) return urgencyDifference
    const time = (value) => value?.toMillis?.() ?? new Date(value ?? 0).getTime()
    return time(b.createdAt) - time(a.createdAt)
  }), [requests])

  function update(key, value) { setForm((current) => ({ ...current, [key]: value })) }

  async function submitRequest(event) {
    event.preventDefault(); setNotice(null)
    if (!/^\d{10}$/.test(form.phone)) { setPhoneError('Enter exactly 10 digits for the contact number.'); return }
    setPhoneError('')
    if (!db) { setNotice({ type: 'error', text: 'Firebase is not configured.' }); return }
    setSaving(true)
    try {
      const requestRef = await addDoc(collection(db, 'BloodRequests'), {
        ...form, unitsNeeded: Number(form.unitsNeeded), phone: form.phone,
        ...coordinates, fulfilled: false, status: 'active', createdAt: serverTimestamp(),
      })
      let pushNote = ''
      try {
        const response = await fetch('/api/notify-sos', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: requestRef.id, bloodGroup: form.bloodGroup, hospital: form.hospitalName, city: form.city, units: Number(form.unitsNeeded), urgency: form.urgency, contactPhone: `${form.countryCode}${form.phone}` }),
        })
        if (!response.ok) throw new Error(`Notification service returned ${response.status}: ${await response.text()}`)
        const result = await response.json()
        if (result.status === 'skipped') pushNote = ` Notifications were skipped: ${result.reason || 'server delivery is not configured'}.`
      } catch (pushError) {
        console.error('SOS was posted, but its notification request failed.', pushError)
        pushNote = ' The notification service could not be reached, but your request is live.'
      }
      setNotice({ type: 'success', text: `Your emergency request is now live.${pushNote}` })
      setForm(blankRequest); setCoordinates({ latitude: null, longitude: null }); setMapPlace('')
    } catch (error) {
      console.error('Unable to post blood request', error)
      setNotice({ type: 'error', text: error.code === 'permission-denied' ? 'Firestore denied this request. Review your BloodRequests rules.' : 'Could not post your request. Try again.' })
    } finally { setSaving(false) }
  }

  async function copyRequest(request) {
    try {
      await navigator.clipboard.writeText(requestShareText(request))
      setNotice({ type: 'success', text: 'Emergency request copied and ready to share.' })
    } catch {
      setNotice({ type: 'error', text: 'Clipboard access is unavailable. Use Share on WhatsApp instead.' })
    }
  }

  return <section className="sos-page"><header className="sos-heading"><div><span className="section-overline">COMMUNITY EMERGENCY FEED</span><h2>Urgent Requests (SOS)</h2><p>Post a request or respond to someone who needs blood now.</p></div><div className="sos-live-count"><span />{activeRequests.length} active requests</div></header>
    <div className="sos-layout"><section className="sos-form-panel"><div className="section-kicker"><HeartPulse size={16} /> Post a blood request</div><p className="sos-form-intro">Share the hospital and a contact number so nearby donors can respond.</p>
      {notice && <div className={`notice ${notice.type}`} role="status">{notice.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}{notice.text}</div>}
      <form className="sos-form" onSubmit={submitRequest}>
        <label>Patient / bystander name<input required maxLength={100} value={form.patientName} onChange={(event) => update('patientName', event.target.value)} placeholder="Name for donor reference" /></label>
        <div className="sos-form-row"><label>Blood group<select required value={form.bloodGroup} onChange={(event) => update('bloodGroup', event.target.value)}><option value="">Select group</option>{BLOOD_GROUPS.map((group) => <option key={group}>{group}</option>)}</select></label><label>Units needed<select value={form.unitsNeeded} onChange={(event) => update('unitsNeeded', event.target.value)}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} {index ? 'units' : 'unit'}</option>)}</select></label></div>
        <label>Hospital name<input required maxLength={150} value={form.hospitalName} onChange={(event) => update('hospitalName', event.target.value)} placeholder="Hospital or medical center" /></label>
        <label>Hospital city<input required maxLength={100} value={form.city} onChange={(event) => update('city', event.target.value)} placeholder="City or district" /></label>
        <div className="sos-form-row"><label>Urgency<select value={form.urgency} onChange={(event) => update('urgency', event.target.value)}>{URGENCY.map((urgency) => <option key={urgency}>{urgency}</option>)}</select></label><label>Contact phone<div className="phone-input"><select aria-label="Country calling code" value={form.countryCode} onChange={(event) => update('countryCode', event.target.value)}><option value="+91">+91 India</option><option value="+1">+1 US / Canada</option><option value="+44">+44 UK</option><option value="+971">+971 UAE</option><option value="+966">+966 Saudi Arabia</option></select><input required type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={form.phone} onChange={(event) => { const value = event.target.value.replace(/\D/g, '').slice(0, 10); update('phone', value); if (value.length === 10) setPhoneError('') }} onInvalid={() => setPhoneError('Enter exactly 10 digits for the contact number.')} placeholder="10-digit number" /></div>{phoneError && <span className="field-error" role="alert">{phoneError}</span>}</label></div>
        <div className="sos-map-row"><span><MapPin size={15} />{mapPlace || 'Hospital map location (optional)'}</span><button type="button" className="location-button" onClick={() => setMapOpen(true)}>Choose on map</button></div>
        <button type="submit" className="sos-submit" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={17} />Posting request…</> : 'Post SOS request'}</button>
        <small>Your phone and request details will be visible in the public emergency feed.</small>
      </form>
    </section>
    <section className="sos-feed"><div className="sos-feed-heading"><div><h3>Active requests</h3><p>Sorted by urgency and newest first</p></div><span className="sos-live-tag">LIVE</span></div>
      {loading ? <div className="state-box"><span className="loading-spinner" /><strong>Loading requests</strong></div> : feedError ? <div className="state-box error-state"><strong>Requests unavailable</strong><span>{feedError}</span></div> : activeRequests.length === 0 ? <div className="state-box"><div className="empty-icon"><HeartPulse size={20} /></div><strong>No active blood requests</strong><span>New SOS requests will appear here.</span></div> : <div className="sos-request-list">{activeRequests.map((request) => {
        const digits = `${String(request.countryCode || '+91').replace(/\D/g, '')}${String(request.phone || '').replace(/\D/g, '')}`
        const message = `Hi, I saw your urgent ${request.bloodGroup} request on LifelineFinder for ${request.hospitalName}. I am available to donate.`
        const shareText = requestShareText(request)
        const urgencyClass = urgencyRank.get(request.urgency) === 0 ? 'critical' : urgencyRank.get(request.urgency) === 1 ? 'urgent' : 'scheduled'
        return <article className="sos-request-card" key={request.id}><div className="sos-request-top"><span className={`urgency-badge ${urgencyClass}`}>{request.urgency}</span><time>{requestDate(request.createdAt)}</time></div><div className="sos-blood-line"><span className="sos-blood-badge">{request.bloodGroup}</span><div><h4>{request.unitsNeeded} {Number(request.unitsNeeded) === 1 ? 'unit' : 'units'} needed</h4><span>Request from {request.patientName}</span></div></div><div className="sos-hospital"><strong>{request.hospitalName}</strong><span><MapPin size={14} />{request.city}</span></div><div className="sos-request-actions"><a className="sos-help-button" href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} />I Can Donate</a><a className="sos-call-button" href={`tel:+${digits}`} aria-label={`Call request contact ${request.patientName}`}><Phone size={16} />Call</a><a className="sos-share-button" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer"><Share2 size={15} />Share on WhatsApp</a><button type="button" className="sos-copy-button" onClick={() => copyRequest(request)}><Copy size={14} />Copy request</button></div></article>
      })}</div>}
    </section></div>
    {mapOpen && <Suspense fallback={<div className="map-loading-overlay" role="status">Loading map…</div>}><LocationPickerMap initialPosition={coordinates} initialPlaceName={mapPlace} onConfirm={(location) => { setCoordinates({ latitude: location.latitude, longitude: location.longitude }); if (location.city) { setMapPlace(location.city); setForm((current) => ({ ...current, city: current.city || location.city })) }; setMapOpen(false) }} onCancel={() => setMapOpen(false)} /></Suspense>}
  </section>
}
