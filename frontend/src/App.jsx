import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { Activity, ArrowRight, Heart, ShieldCheck, UsersRound } from 'lucide-react'
import { db, firebaseReady } from './firebase/config.js'
import { subscribeToForegroundMessages } from './firebase/config.js'
import { normalizeDonor } from './utils/distance.js'
import Navbar from './components/Navbar.jsx'
import DonorForm from './components/DonorForm.jsx'
import DonorSearch from './components/DonorSearch.jsx'
import AdminDashboard from './components/AdminDashboard.jsx'
import EmergencyRequests from './components/EmergencyRequests.jsx'
import DonorSelfService from './components/DonorSelfService.jsx'

const ADMIN_SESSION_KEY = 'lifelinefinder-admin-session'

export default function App() {
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'sos' ? 'sos' : 'find')
  const [pushToast, setPushToast] = useState(null)
  const [donors, setDonors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [listenerKey, setListenerKey] = useState(0)
  const [adminAuthenticated, setAdminAuthenticated] = useState(() => sessionStorage.getItem(ADMIN_SESSION_KEY) === 'true')

  function navigateTo(nextTab) {
    setTab(nextTab)
    window.requestAnimationFrame(() => {
      const targetId = nextTab === 'register' ? 'donor-registration' : nextTab === 'admin' ? 'admin-dashboard' : nextTab === 'sos' ? 'emergency-requests' : nextTab === 'status' ? 'donor-self-service' : 'donor-search'
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  useEffect(() => {
    if (!db) { setLoading(false); setError('Firebase configuration is missing. Add values to frontend/.env and restart Vite.'); return }
    setLoading(true); setError('')
    return onSnapshot(collection(db, 'Donors'), (snapshot) => {
      setDonors(snapshot.docs.map((doc) => normalizeDonor(doc.id, doc.data())))
      setLoading(false)
    }, (err) => {
      console.error('Unable to load donors', err)
      setError(err.code === 'permission-denied' ? 'Firestore denied access. Check the Donors collection security rules.' : 'Check your internet connection and Firebase setup.')
      setLoading(false)
    })
  }, [listenerKey])

  useEffect(() => {
    let unsubscribe = () => {}
    let active = true
    subscribeToForegroundMessages((payload) => {
      const title = payload.data?.title || payload.notification?.title || 'Urgent blood request'
      const body = payload.data?.body || payload.notification?.body || 'A matching SOS request has been posted.'
      setPushToast({ title, body })
    }).then((stop) => { if (active) unsubscribe = stop; else stop() })
    return () => { active = false; unsubscribe() }
  }, [])

  const availableCount = donors.filter((donor) => donor.available).length
  return <div id="top" className="app-shell"><Navbar count={availableCount} activeTab={tab} onTabChange={navigateTo} />
    {pushToast && <div className="push-toast" role="status"><div><strong>{pushToast.title}</strong><span>{pushToast.body}</span></div><button type="button" aria-label="Dismiss notification" onClick={() => setPushToast(null)}>×</button></div>}
    <main><section className="hero"><div className="hero-copy"><span className="hero-eyebrow"><span className="pulse-dot" />A COMMUNITY THAT CARES</span><h1>Give blood.<br /><span>Give someone</span><br />another tomorrow.</h1><p>When every second counts, a nearby donor can make all the difference. Find your match or become someone’s lifeline today.</p><button type="button" className="hero-cta" onClick={() => navigateTo('register')}>Become a donor <ArrowRight size={17} /></button><div className="hero-trust"><span><ShieldCheck size={16} /> Community powered</span><span><Heart size={15} /> Every donor matters</span></div></div>
      <div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-dot dot-one" /><div className="art-dot dot-two" /><div className="art-dot dot-three" /><div className="art-circle"><div className="art-inner"><Heart size={67} strokeWidth={1.7} /></div></div><div className="floating-card float-top"><span className="float-icon"><Activity size={18} /></span><span><strong>Here for each other</strong><small>One community, one heartbeat</small></span></div><div className="floating-card float-bottom"><span className="float-icon mint"><UsersRound size={18} /></span><span><strong>{availableCount} ready to help</strong><small>Donors in our community</small></span><span className="online-dot" /></div><span className="art-label">A LITTLE KINDNESS GOES A LONG WAY</span></div></section>
      {!firebaseReady && <div className="config-banner"><ShieldCheck size={17} /><span>Firebase setup needed: add your web app configuration in <code>frontend/.env</code>, then restart the frontend.</span></div>}
      <section id={tab === 'admin' ? 'admin-dashboard' : tab === 'sos' ? 'emergency-requests' : tab === 'status' ? 'donor-self-service' : undefined} className="content-section">{tab === 'admin' ? <AdminDashboard donors={donors} db={db} authenticated={adminAuthenticated} onAuthenticated={() => setAdminAuthenticated(true)} onLogout={() => { setAdminAuthenticated(false); setTab('admin') }} /> : tab === 'sos' ? <EmergencyRequests db={db} /> : tab === 'status' ? <DonorSelfService db={db} /> : <><div className="content-intro"><div><span className="section-overline">THE LIFELINE COMMUNITY</span><h2>Help is closer than you think.</h2></div><p>A simple connection can make an extraordinary difference. Search for a donor or add yourself to the community.</p></div>
        <div className="workspace-grid"><div id="donor-search"><DonorSearch donors={donors} loading={loading} error={error} onRetry={() => setListenerKey((key) => key + 1)} /></div><div id="donor-registration"><DonorForm db={db} onSaved={() => navigateTo('find')} /></div></div>
      </>}</section><footer className="footer"><a className="brand footer-brand" href="#top"><span className="brand-mark"><Heart size={18} /></span><span>Lifeline<span className="brand-light">Finder</span></span></a><span>Made with care, for the people who care.</span><a href="mailto:privacy@lifelinefinder.org">Privacy & contact</a></footer>
    </main></div>
}
