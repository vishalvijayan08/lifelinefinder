import { useState } from 'react'
import { collection, getDocs, query, updateDoc, where, doc } from 'firebase/firestore'
import { AlertCircle, CheckCircle2, HeartPulse, LoaderCircle, ShieldCheck } from 'lucide-react'
import { formatEligibilityDate, getDonorEligibility } from '../utils/eligibility.js'
import { hashDonorPin } from '../utils/pin.js'
import { requestNotificationPermissionAndToken } from '../firebase/config.js'

const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

export default function DonorSelfService({ db }) {
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [donor, setDonor] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function verify(event) {
    event.preventDefault(); setError(''); setNotice('')
    if (!/^\d{10}$/.test(phone) || !/^\d{4}$/.test(pin)) { setError('Enter your 10-digit phone number and 4-digit status PIN.'); return }
    if (!db) { setError('Firebase is not configured.'); return }
    setBusy(true)
    try {
      const snapshot = await getDocs(query(collection(db, 'Donors'), where('phone', '==', phone)))
      let match = null
      for (const donorDoc of snapshot.docs) {
        const data = donorDoc.data()
        if (data.pinSalt && data.pinHash && await hashDonorPin(data.pinSalt, pin) === data.pinHash) {
          match = { id: donorDoc.id, ...data }
          break
        }
      }
      if (!match) setError(snapshot.empty ? 'No donor account was found for that phone number.' : 'Phone number or PIN is incorrect. Donors registered before PIN setup need to register again to enable self-service.')
      else { setDonor(match); setNotice('Identity verified. You can update your donor status below.') }
    } catch (lookupError) {
      console.error('Unable to verify donor profile', lookupError)
      setError(lookupError.code === 'permission-denied' ? 'Firestore rules denied profile lookup. Allow donor reads for this development app.' : 'Could not verify your profile. Please try again.')
    } finally { setBusy(false) }
  }

  async function updateAvailability(available) {
    if (!donor || !db) return
    setBusy(true); setError(''); setNotice('')
    try {
      await updateDoc(doc(db, 'Donors', donor.id), { available })
      setDonor((current) => ({ ...current, available }))
      setNotice(`Your status is now ${available ? 'Available' : 'Unavailable'}.`)
    } catch (updateError) {
      console.error('Unable to update donor availability', updateError)
      setError('Could not update your status. Check Firestore update rules and try again.')
    } finally { setBusy(false) }
  }

  async function markDonatedToday() {
    if (!donor || !db) return
    setBusy(true); setError(''); setNotice('')
    try {
      const date = localToday()
      await updateDoc(doc(db, 'Donors', donor.id), { lastDonatedDate: date, available: false })
      setDonor((current) => ({ ...current, lastDonatedDate: date, available: false }))
      setNotice('Thank you for donating. Your 90-day recovery period has started, and your profile is unavailable during recovery.')
    } catch (updateError) {
      console.error('Unable to record donation date', updateError)
      setError('Could not save your donation date. Check Firestore update rules and try again.')
    } finally { setBusy(false) }
  }

  async function enablePushAlerts() {
    if (!donor || !db) return
    setBusy(true); setError(''); setNotice('')
    try {
      const fcmToken = await requestNotificationPermissionAndToken()
      await updateDoc(doc(db, 'Donors', donor.id), { fcmToken })
      setDonor((current) => ({ ...current, fcmToken }))
      setNotice('Emergency SOS push alerts are enabled on this browser.')
    } catch (pushError) {
      setError(pushError.message || 'Could not enable push alerts. Check your browser notification settings.')
    } finally { setBusy(false) }
  }

  const eligibility = donor ? getDonorEligibility(donor.lastDonatedDate) : null
  return <section className="self-service-page"><div className="self-service-card"><div className="admin-lock"><ShieldCheck size={23} /></div><span className="section-overline">DONOR SELF-SERVICE</span><h2>Update My Status</h2><p>Verify the phone number and PIN you used when registering.</p>
    {!donor ? <form className="admin-login-form" onSubmit={verify}><label>10-digit phone number<input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} required value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="9876543210" /></label><label>4-digit status PIN<input type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} required value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Your PIN" /></label><button type="submit" className="submit-button" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17} />Verifying…</> : 'Verify my profile'}</button></form> : <div className="self-service-profile"><div className="self-profile-top"><div><strong>{donor.fullName}</strong><span>{donor.bloodGroup} · {donor.city}</span></div><button type="button" className="self-change-button" onClick={() => { setDonor(null); setPin(''); setNotice(''); setError('') }}>Not you?</button></div><div className="self-status-line"><span className={donor.available && eligibility.eligible ? 'table-status active' : 'table-status inactive'}><i />{donor.available && eligibility.eligible ? 'Available' : 'Unavailable'}</span>{!eligibility.eligible && <span className="recovery-badge">In Recovery · Eligible on {formatEligibilityDate(eligibility.eligibleDate)}</span>}</div><div className="self-service-actions"><button type="button" className={donor.available ? 'self-status-button unavailable' : 'self-status-button available'} disabled={busy} onClick={() => updateAvailability(!donor.available)}>{busy ? <LoaderCircle className="spin" size={16} /> : null}{donor.available ? 'Set unavailable' : 'Set available'}</button><button type="button" className="self-donated-button" disabled={busy} onClick={markDonatedToday}><HeartPulse size={16} />I Donated Today</button></div><small>Availability changes do not override the 90-day recovery period.</small></div>}
    {donor && <button type="button" className="self-status-button available self-push-button" disabled={busy} onClick={enablePushAlerts}>{busy ? <LoaderCircle className="spin" size={16} /> : <ShieldCheck size={16} />}{donor.fcmToken ? 'Refresh SOS push alerts' : 'Enable Emergency SOS Push Alerts'}</button>}
    {busy && !donor && <p className="self-progress" role="status"><LoaderCircle className="spin" size={14} />Checking your donor record…</p>}
    {error && <div className="notice error" role="alert"><AlertCircle size={17} />{error}</div>}
    {notice && <div className="notice success" role="status"><CheckCircle2 size={17} />{notice}</div>}
  </div></section>
}
