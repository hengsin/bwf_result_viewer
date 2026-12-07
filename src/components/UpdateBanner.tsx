import { useI18n } from '../lib/i18n'
import { getSafeReleaseUrl } from '../lib/update'

interface UpdateBannerProps {
  currentVersion: string
  latestVersion: string
  releaseUrl: string | null
  onDismiss: () => void
}

/**
 * Non-modal floating update notice for the standalone desktop build.
 * Positioned fixed at bottom-start so it does not shift layout while reading.
 */
export function UpdateBanner({
  currentVersion,
  latestVersion,
  releaseUrl,
  onDismiss,
}: UpdateBannerProps) {
  const { t } = useI18n()
  const safeUrl = getSafeReleaseUrl(releaseUrl)

  return (
    <aside className="update-banner" aria-label={t('update.ariaLabel')}>
      <div className="update-banner-accent" aria-hidden="true" />
      <div className="update-banner-body">
        <div className="update-banner-title">{t('update.title', { version: latestVersion })}</div>
        <p className="update-banner-message">
          {t('update.message', { current: currentVersion })}
        </p>
        <div className="update-banner-actions">
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="update-banner-link"
          >
            {t('update.download')}
          </a>
        </div>
      </div>
      <button
        type="button"
        className="update-banner-close"
        aria-label={t('update.closeAria', { version: latestVersion })}
        onClick={onDismiss}
      >
        <span aria-hidden="true">×</span>
      </button>
    </aside>
  )
}
