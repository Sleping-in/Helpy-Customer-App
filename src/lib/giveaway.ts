import type { AppLanguage } from './app-language'
import { HelpyApiError, request } from './helpy-api'
import { hasUserSession } from './session'

export type GiveawayCampaign = {
  start_date: string
  end_date: string
  starts_at: string
  closes_at: string
  draws: string[]
  server_time: string
  entry_cost_minor: number
}

export type GiveawayLeader = { rank: number; display_name: string | null; entries: number; is_you: boolean }

type Giveaway = {
  campaign: GiveawayCampaign
  leaders: GiveawayLeader[]
  me: { rank: number | null; entries: number }
}

export async function loadGiveaway(signal: AbortSignal, language: AppLanguage) {
  if (!await hasUserSession()) throw new HelpyApiError('Sign in to see your entries', 401)
  const data = await request<Giveaway>('giveaway/leaderboard', { signal, language })
  return { ...data, receivedAt: Date.now() }
}

export function giveawayCountdown(campaign: GiveawayCampaign, now: number) {
  const draw = campaign.draws.find(value => Date.parse(value) > now)
  if (draw) return { label: 'Next draw', at: Date.parse(draw) }
  const opens = Date.parse(campaign.starts_at)
  if (opens > now) return { label: 'Entries open in', at: opens }
  const closes = Date.parse(campaign.closes_at)
  if (closes > now) return { label: 'Entries close in', at: closes }
  return undefined
}
