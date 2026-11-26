export const DONATION_COOLDOWN_DAYS = 90
const DAY_MS = 24 * 60 * 60 * 1000

export function getDonorEligibility(lastDonatedDate, now = new Date()) {
  if (!lastDonatedDate) return { eligible: true, eligibleDate: null, daysRemaining: 0 }
  const last = new Date(`${String(lastDonatedDate).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(last.getTime())) return { eligible: true, eligibleDate: null, daysRemaining: 0 }
  const eligibleDate = new Date(last)
  eligibleDate.setDate(eligibleDate.getDate() + DONATION_COOLDOWN_DAYS)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const daysRemaining = Math.max(0, Math.ceil((eligibleDate.getTime() - today.getTime()) / DAY_MS))
  return { eligible: daysRemaining === 0, eligibleDate, daysRemaining }
}

export function formatEligibilityDate(date) {
  return date instanceof Date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
    : ''
}
