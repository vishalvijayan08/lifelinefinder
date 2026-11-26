import { HeartPulse, Menu, X } from 'lucide-react'
import { useState } from 'react'

export default function Navbar({ count, activeTab, onTabChange }) {
  const [open, setOpen] = useState(false)
  const tabs = [{ id: 'find', label: 'Find donors' }, { id: 'register', label: 'Register as donor' }, { id: 'sos', label: 'Urgent Requests (SOS)' }, { id: 'status', label: 'Update My Status' }, { id: 'admin', label: 'Admin' }]
  return <header className="site-header"><div className="nav-wrap">
    <a className="brand" href="#top" aria-label="LifelineFinder home" onClick={() => setOpen(false)}><span className="brand-mark"><HeartPulse size={22} /></span><span>Lifeline<span className="brand-light">Finder</span></span></a>
    <div className="nav-right"><span className="donor-count"><span className="live-dot" />{count} donors nearby</span>
      <nav className={open ? 'nav-links open' : 'nav-links'} aria-label="Main navigation">
        {tabs.map((tab) => <button type="button" key={tab.id} aria-current={activeTab === tab.id ? 'page' : undefined} className={activeTab === tab.id ? 'nav-link active' : 'nav-link'} onClick={() => { onTabChange(tab.id); setOpen(false) }}>{tab.label}</button>)}
      </nav>
      <button type="button" className="menu-button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}>{open ? <X /> : <Menu />}</button>
    </div>
  </div></header>
}
