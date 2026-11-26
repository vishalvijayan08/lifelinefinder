import { MapPin, Phone, Heart, Clock3, MessageCircle, MessageSquareText } from 'lucide-react'
import { formatContactLinks } from '../utils/distance.js'
import { formatEligibilityDate, getDonorEligibility } from '../utils/eligibility.js'

export default function DonorCard({ donor, distance }) {
  const initials = donor.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
  const links = formatContactLinks(donor)
  const eligibility = getDonorEligibility(donor.lastDonatedDate)
  const inRecovery = !eligibility.eligible
  const contactEnabled = donor.available && eligibility.eligible && Boolean(links.digits)
  const disabledReason = inRecovery ? `In recovery until ${formatEligibilityDate(eligibility.eligibleDate)}` : !donor.available ? 'This donor is currently unavailable' : 'Phone number not listed'
  return <article className="donor-card">
    <div className="card-top"><div className="avatar">{initials || <Heart size={19} />}</div><div className="person"><h3>{donor.fullName}</h3><span className="person-location"><MapPin size={14} />{donor.city || 'Location not provided'}</span></div><span className="blood-badge">{donor.bloodGroup || '—'}</span></div>
    <div className="card-meta"><div className="card-status-stack"><span className={donor.available && eligibility.eligible ? 'availability available' : 'availability unavailable'}><i />{donor.available && eligibility.eligible ? 'Available to donate' : 'Currently unavailable'}</span>{inRecovery && <span className="recovery-badge">In Recovery · Eligible on {formatEligibilityDate(eligibility.eligibleDate)}</span>}</div>{distance != null && <span className="distance"><MapPin size={14} />{distance.toFixed(1)} km away</span>}</div>
    <div className="card-footer"><span className="response-note"><Clock3 size={14} />{contactEnabled ? 'Please confirm availability' : disabledReason}</span><div className="contact-actions">
      {contactEnabled ? <>
        <a className="contact-button contact-call" href={links.callUrl} aria-label={`Call ${donor.fullName}`}><Phone size={15} /><span>Call</span></a>
        <a className="contact-button contact-whatsapp" href={links.whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${donor.fullName}`}><MessageCircle size={15} /><span>WhatsApp</span></a>
        <a className="contact-button contact-sms" href={links.smsUrl} aria-label={`Send SMS to ${donor.fullName}`}><MessageSquareText size={15} /><span>Message</span></a>
      </> : <>
        <button type="button" className="contact-button contact-call muted" disabled title={disabledReason}><Phone size={15} /><span>Call</span></button>
        <button type="button" className="contact-button contact-whatsapp muted" disabled title={disabledReason}><MessageCircle size={15} /><span>WhatsApp</span></button>
        <button type="button" className="contact-button contact-sms muted" disabled title={disabledReason}><MessageSquareText size={15} /><span>Message</span></button>
      </>}
    </div></div>
  </article>
}
