import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { BwfPlayer } from '../lib/bwf'
import { translateDrawEventName, useI18n, type AppLocale } from '../lib/i18n'
import {
  fetchPlayerProfile,
  getCachedPlayerProfile,
  type PlayerProfileData,
} from '../lib/playerProfile'
import { playerDisplayName, toSafeHttpsUrl } from '../lib/schedule'
import { CountryFlag } from './CountryFlag'

export interface HoveredPlayerTarget {
  triggerKey: string
  player: BwfPlayer
  eventName: string
  partnerId: string | null
  profileUrl: string | null
}

interface PlayerHovercardProps {
  hovercardId: string
  hovercardRef: RefObject<HTMLDivElement | null>
  target: HoveredPlayerTarget | null
  fallbackPosition: { top: number; left: number } | null
  onMouseEnterCard: () => void
  onMouseLeaveCard: () => void
}

function deriveInitials(player: BwfPlayer, displayName: string): string {
  const raw = player.initials?.trim()
  if (raw) {
    return raw.slice(0, 3).toUpperCase()
  }
  const parts = displayName.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase()
  }
  return displayName.slice(0, 2).toUpperCase() || '?'
}

function formatRankDate(raw: string | null, intlLocale: string): string | null {
  if (!raw) {
    return null
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!match) {
    return raw
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  if (Number.isNaN(date.getTime())) {
    return raw
  }
  return new Intl.DateTimeFormat(intlLocale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function localizeProfileEventLabel(locale: AppLocale, rawEventLabel: string | null | undefined): string {
  const trimmed = rawEventLabel?.trim() ?? ''
  if (!trimmed) {
    return ''
  }
  if (/\bwomen'?s?\s+singles?\b|\bws\b/i.test(trimmed)) return translateDrawEventName(locale, 'WS', trimmed, false)
  if (/\bmen'?s?\s+singles?\b|\bms\b/i.test(trimmed)) return translateDrawEventName(locale, 'MS', trimmed, false)
  if (/\bwomen'?s?\s+doubles?\b|\bwd\b/i.test(trimmed)) return translateDrawEventName(locale, 'WD', trimmed, false)
  if (/\bmen'?s?\s+doubles?\b|\bmd\b/i.test(trimmed)) return translateDrawEventName(locale, 'MD', trimmed, false)
  if (/\bmixed\s+doubles?\b|\bxd\b/i.test(trimmed)) return translateDrawEventName(locale, 'XD', trimmed, false)
  return trimmed
}

/**
 * Shared hint popover hovercard displaying a player's BWF profile, ranking, and bio details.
 */
export function PlayerHovercard({
  hovercardId,
  hovercardRef,
  target,
  fallbackPosition,
  onMouseEnterCard,
  onMouseLeaveCard,
}: PlayerHovercardProps) {
  const { locale, intlLocale, t } = useI18n()
  const playerId = target?.player.id?.trim() ?? ''
  const eventName = target?.eventName ?? ''
  const partnerId = target?.partnerId ?? null

  const [loadedState, setLoadedState] = useState<{
    key: string
    data: PlayerProfileData
  } | null>(null)
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null)

  const requestKey = target ? `${playerId}|${eventName}|${partnerId ?? ''}` : ''
  const cachedProfile = target ? getCachedPlayerProfile(playerId, eventName, partnerId) : null
  const profile = cachedProfile ?? (loadedState?.key === requestKey ? loadedState.data : null)
  const isLoading = Boolean(target && !profile)

  useEffect(() => {
    if (!target || cachedProfile) {
      return
    }
    let cancelled = false
    const activeKey = requestKey
    void fetchPlayerProfile(target.player, target.eventName, target.partnerId).then((data) => {
      if (!cancelled) {
        setLoadedState({ key: activeKey, data })
      }
    })
    return () => {
      cancelled = true
    }
  }, [target, cachedProfile, requestKey])

  const displayName = target ? playerDisplayName(target.player) : ''
  const avatarUrl = target ? toSafeHttpsUrl(target.player.avatar?.thumbnailUrl) : null
  const showAvatarImg = Boolean(avatarUrl && failedAvatarUrl !== avatarUrl)
  const initials = target ? deriveInitials(target.player, displayName) : ''
  const countryLabel = target?.player.countryName?.trim() || target?.player.countryCode?.trim() || ''

  const hasBioStats = Boolean(
    profile &&
      (profile.age !== null ||
        profile.hand !== null ||
        profile.heightCm !== null ||
        profile.residence !== null ||
        profile.placeOfBirth !== null ||
        profile.prizeMoney !== null),
  )
  const hasRanking = Boolean(profile && (profile.currentRank !== null || profile.highestRank !== null))
  const highestDateLabel = formatRankDate(profile?.highestRankDate ?? null, intlLocale)
  const localizedEventLabel = localizeProfileEventLabel(locale, profile?.eventLabel)
  const localizedHand = profile?.hand
    ? /left/i.test(profile.hand)
      ? t('player.leftHanded')
      : /right/i.test(profile.hand)
        ? t('player.rightHanded')
        : profile.hand
    : null

  return (
    <div
      id={hovercardId}
      ref={hovercardRef}
      role="tooltip"
      className="player-hovercard"
      style={fallbackPosition ? { top: `${fallbackPosition.top}px`, left: `${fallbackPosition.left}px` } : undefined}
      onMouseEnter={onMouseEnterCard}
      onMouseLeave={onMouseLeaveCard}
      {...({ popover: 'hint' } as Record<string, string>)}
    >
      {target ? (
        <div className="player-hovercard-content">
          <div className="player-hovercard-header">
            {showAvatarImg && avatarUrl ? (
              <img
                className="player-hovercard-avatar"
                src={avatarUrl}
                alt=""
                width={54}
                height={54}
                loading="eager"
                decoding="async"
                onError={() => setFailedAvatarUrl(avatarUrl)}
              />
            ) : (
              <span className="player-hovercard-avatar-fallback" aria-hidden="true">
                {initials}
              </span>
            )}

            <div className="player-hovercard-identity">
              <div className="player-hovercard-name">{displayName}</div>
              {countryLabel ? (
                <div className="player-hovercard-country">
                  <CountryFlag
                    flagUrl={target.player.countryFlagUrl}
                    countryCode={target.player.countryCode}
                    countryName={target.player.countryName}
                  />
                  <span>{countryLabel}</span>
                </div>
              ) : null}
            </div>
          </div>

          {isLoading ? (
            <div className="player-hovercard-loading">{t('player.loading')}</div>
          ) : (
            <>
              {hasRanking && profile ? (
                <div className="player-hovercard-ranking">
                  {localizedEventLabel ? (
                    <div className="player-hovercard-event">{localizedEventLabel}</div>
                  ) : null}
                  <div className="player-hovercard-ranks-row">
                    {profile.currentRank !== null ? (
                      <div className="player-hovercard-rank-box">
                        <span className="player-hovercard-stat-label">{t('player.worldRank')}</span>
                        <span className="player-hovercard-rank-value">#{profile.currentRank}</span>
                      </div>
                    ) : null}
                    {profile.highestRank !== null ? (
                      <div className="player-hovercard-rank-box">
                        <span className="player-hovercard-stat-label">{t('player.careerHigh')}</span>
                        <span className="player-hovercard-rank-value">
                          #{profile.highestRank}
                          {highestDateLabel ? (
                            <span className="player-hovercard-rank-date"> ({highestDateLabel})</span>
                          ) : null}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {hasBioStats && profile ? (
                <dl className="player-hovercard-stats">
                  {profile.age !== null ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.age')}</dt>
                      <dd>{profile.age}</dd>
                    </div>
                  ) : null}
                  {localizedHand ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.plays')}</dt>
                      <dd>{localizedHand}</dd>
                    </div>
                  ) : null}
                  {profile.heightCm !== null ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.height')}</dt>
                      <dd>{t('player.heightUnit', { cm: profile.heightCm })}</dd>
                    </div>
                  ) : null}
                  {profile.residence ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.residence')}</dt>
                      <dd>{profile.residence}</dd>
                    </div>
                  ) : null}
                  {!profile.residence && profile.placeOfBirth ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.birthplace')}</dt>
                      <dd>{profile.placeOfBirth}</dd>
                    </div>
                  ) : null}
                  {profile.prizeMoney ? (
                    <div className="player-hovercard-stat">
                      <dt>{t('player.prizeMoney')}</dt>
                      <dd>${profile.prizeMoney}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : !hasRanking ? (
                <div className="player-hovercard-empty">{t('player.noBio')}</div>
              ) : null}
            </>
          )}

          {target.profileUrl ? (
            <div className="player-hovercard-hint">{t('player.openProfileHint')}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
