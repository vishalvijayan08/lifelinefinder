import { useEffect, useMemo, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { Activity, AlertCircle, CheckCircle2, LogOut, Search, ShieldCheck, Trash2, UsersRound, HeartPulse } from 'lucide-react'
import { BLOOD_GROUPS, formatFullPhone } from '../utils/distance.js'
import { formatEligibilityDate, getDonorEligibility } from '../utils/eligibility.js'

const SESSION_KEY = 'lifelinefinder-admin-session'

function registeredDate(value) {
  if (!value) return '—'
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export default function AdminDashboard({ donors, db, authenticated, onAuthenticated, onLogout }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [query, setQuery] = useState('')
  const [bloodGroup, setBloodGroup] = useState('')
  const [deletingId, setDeletingId] = useState('')
  const [notice, setNotice] = useState(null)
  const [section, setSection] = useState('donors')
  const [requests, setRequests] = useState([])
  const [requestLoading, setRequestLoading] = useState(false)
  const [requestError, setRequestError] = useState('')

  useEffect(() => {
    if (!authenticated || !db) return undefined
    setRequestLoading(true)
    return onSnapshot(collection(db, 'BloodRequests'), (snapshot) => {
      setRequests(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })))
      setRequestLoading(false); setRequestError('')
    }, (error) => {
      setRequestLoading(false)
      setRequestError(error.code === 'permission-denied' ? 'Firestore rules denied BloodRequests access.' : 'Could not load blood requests.')
    })
  }, [authenticated, db])

  const breakdown = BLOOD_GROUPS.map((group) => ({ group, count: donors.filter((donor) => donor.bloodGroup === group).length }))
  const visibleDonors = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return donors.filter((donor) => {
      const phone = formatFullPhone(donor).toLowerCase()
      return (!bloodGroup || donor.bloodGroup === bloodGroup) && (!normalizedQuery || [donor.fullName, donor.city, donor.bloodGroup, phone].some((field) => String(field ?? '').toLowerCase().includes(normalizedQuery)))
    })
  }, [donors, query, bloodGroup])

  function login(event) {
    event.preventDefault()
    if (username === 'Admin' && password === 'Admin123') {
      sessionStorage.setItem(SESSION_KEY, 'true')
      setLoginError('')
      onAuthenticated()
    } else setLoginError('Username or password is incorrect.')
  }

  async function removeDonor(donor) {
    if (!db || !window.confirm(`Delete ${donor.fullName}'s donor record? This cannot be undone.`)) return
    setDeletingId(donor.id)
    setNotice(null)
    try {
      await deleteDoc(doc(db, 'Donors', donor.id))
      setNotice({ type: 'success', text: `${donor.fullName}'s donor record was deleted.` })
    } catch (error) {
      console.error('Unable to delete donor', error)
      setNotice({ type: 'error', text: error.code === 'permission-denied' ? 'Firestore denied deletion. Check the Donors security rules.' : 'The donor record could not be deleted. Please try again.' })
    } finally { setDeletingId('') }
  }

  async function resolveRequest(request) {
    if (!db || !window.confirm(`Mark the ${request.bloodGroup} request at ${request.hospitalName} as fulfilled?`)) return
    try {
      await updateDoc(doc(db, 'BloodRequests', request.id), { fulfilled: true, status: 'fulfilled' })
      setNotice({ type: 'success', text: 'Request marked as fulfilled.' })
    } catch (error) { setNotice({ type: 'error', text: 'Could not update this request. Check Firestore update rules.' }) }
  }

  async function removeRequest(request) {
    if (!db || !window.confirm('Delete this SOS request permanently?')) return
    try {
      await deleteDoc(doc(db, 'BloodRequests', request.id))
      setNotice({ type: 'success', text: 'SOS request deleted.' })
    } catch (error) { setNotice({ type: 'error', text: 'Could not delete this request. Check Firestore delete rules.' }) }
  }

  function logout() {
    sessionStorage.removeItem(SESSION_KEY)
    onLogout()
  }

  if (!authenticated) return <section className="admin-panel admin-login-panel"><div className="admin-login-card"><div className="admin-lock"><ShieldCheck size={23} /></div><span className="section-overline">RESTRICTED AREA</span><h2>Admin sign in</h2><p>Sign in to manage donor records and review community activity.</p>
    {loginError && <div className="notice error" role="alert"><AlertCircle size={17} />{loginError}</div>}
    <form className="admin-login-form" onSubmit={login}><label>Username<input autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label><button type="submit" className="submit-button">Sign in to dashboard</button></form>
    <small className="admin-demo-note">Demo login: <code>Admin</code> / <code>Admin123</code></small></div></section>

  const available = donors.filter((donor) => donor.available && getDonorEligibility(donor.lastDonatedDate).eligible).length
  return <section className="admin-panel"><div className="admin-heading"><div><span className="section-overline">LIFELINEFINDER ADMIN</span><h2>Admin dashboard</h2><p>Manage donor records and community emergency requests.</p></div><button type="button" className="logout-button" onClick={logout}><LogOut size={16} />Logout</button></div>
    <div className="admin-section-tabs"><button type="button" className={section === 'donors' ? 'admin-section-tab active' : 'admin-section-tab'} onClick={() => setSection('donors')}><UsersRound size={15} />Donors</button><button type="button" className={section === 'requests' ? 'admin-section-tab active' : 'admin-section-tab'} onClick={() => setSection('requests')}><HeartPulse size={15} />SOS requests <span>{requests.filter((request) => !request.fulfilled).length}</span></button></div>
    {notice && <div className={`notice ${notice.type}`} role="status">{notice.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}{notice.text}</div>}
    {section === 'donors' ? <>
    <div className="admin-stats"><article className="admin-stat"><span className="stat-icon"><UsersRound size={18} /></span><span>Total donors<strong>{donors.length}</strong></span></article><article className="admin-stat"><span className="stat-icon green"><CheckCircle2 size={18} /></span><span>Available<strong>{available}</strong></span></article><article className="admin-stat"><span className="stat-icon gray"><Activity size={18} /></span><span>Unavailable<strong>{donors.length - available}</strong></span></article></div>
    <div className="blood-breakdown"><h3>Blood group breakdown</h3><div>{breakdown.map(({ group, count }) => <span key={group}><b>{group}</b>{count}</span>)}</div></div>
    <div className="admin-table-heading"><div><h3>Donor records</h3><span>{visibleDonors.length} of {donors.length} records</span></div><div className="admin-filters"><label className="admin-search"><Search size={15} /><input aria-label="Search donors" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, city, phone…" /></label><select aria-label="Filter donors by blood group" value={bloodGroup} onChange={(event) => setBloodGroup(event.target.value)}><option value="">All blood groups</option>{BLOOD_GROUPS.map((group) => <option key={group}>{group}</option>)}</select></div></div>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Full name</th><th>Blood group</th><th>Phone</th><th>City / district</th><th>Availability</th><th>Latitude / longitude</th><th>Last donated</th><th>Eligible date</th><th>Registered</th><th>Actions</th></tr></thead><tbody>{visibleDonors.map((donor) => { const eligibility = getDonorEligibility(donor.lastDonatedDate); return <tr key={donor.id}><td data-label="Full name"><strong>{donor.fullName}</strong></td><td data-label="Blood group"><span className="blood-badge table-blood">{donor.bloodGroup || '—'}</span></td><td data-label="Phone">{formatFullPhone(donor) || '—'}</td><td data-label="City / district">{donor.city || '—'}</td><td data-label="Availability"><span className={donor.available && eligibility.eligible ? 'table-status active' : 'table-status inactive'}><i />{donor.available && eligibility.eligible ? 'Available' : eligibility.eligible ? 'Unavailable' : 'In recovery'}</span></td><td data-label="Coordinates" className="coordinate-cell">{donor.latitude ?? '—'}, {donor.longitude ?? '—'}</td><td data-label="Last donated">{donor.lastDonatedDate || '—'}</td><td data-label="Eligible date">{eligibility.eligibleDate ? formatEligibilityDate(eligibility.eligibleDate) : 'Eligible now'}</td><td data-label="Registered">{registeredDate(donor.createdAt)}</td><td data-label="Actions"><button type="button" className="delete-button" disabled={deletingId === donor.id} onClick={() => removeDonor(donor)}><Trash2 size={14} />{deletingId === donor.id ? 'Deleting…' : 'Delete'}</button></td></tr> })}{visibleDonors.length === 0 && <tr><td className="table-empty" colSpan="10">No donor records match these filters.</td></tr>}</tbody></table></div>
    </> : <section className="admin-requests-section"><h3>SOS requests</h3>{requestLoading ? <div className="state-box"><span className="loading-spinner" /><strong>Loading SOS requests</strong></div> : requestError ? <div className="notice error"><AlertCircle size={17} />{requestError}</div> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Urgency</th><th>Blood / units</th><th>Patient / contact</th><th>Hospital / city</th><th>Status</th><th>Posted</th><th>Actions</th></tr></thead><tbody>{requests.map((request) => <tr key={request.id}><td data-label="Urgency">{request.urgency}</td><td data-label="Blood / units">{request.bloodGroup} · {request.unitsNeeded}</td><td data-label="Patient / contact">{request.patientName} · {formatFullPhone(request)}</td><td data-label="Hospital / city">{request.hospitalName}, {request.city}</td><td data-label="Status"><span className={request.fulfilled ? 'table-status active' : 'table-status inactive'}><i />{request.fulfilled ? 'Fulfilled' : 'Active'}</span></td><td data-label="Posted">{registeredDate(request.createdAt)}</td><td data-label="Actions"><div className="admin-request-actions">{!request.fulfilled && <button type="button" className="resolve-button" onClick={() => resolveRequest(request)}>Mark fulfilled</button>}<button type="button" className="delete-button" onClick={() => removeRequest(request)}><Trash2 size={14} />Delete</button></div></td></tr>)}{requests.length === 0 && <tr><td className="table-empty" colSpan="7">No SOS requests have been posted.</td></tr>}</tbody></table></div>}</section>}
    <p className="admin-security-note"><ShieldCheck size={14} />The demo login is client-side only. Secure donor data with authenticated, server-enforced Firestore rules before deployment.</p>
  </section>
}
