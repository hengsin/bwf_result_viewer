import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { HoveredPlayerTarget } from '../components/PlayerHovercard'
import { fetchPlayerProfile } from './playerProfile'

function computeFallbackPosition(triggerEl: HTMLElement): { top: number; left: number } {
  const rect = triggerEl.getBoundingClientRect()
  const margin = 12
  const cardWidth = Math.min(332, Math.max(240, window.innerWidth - margin * 2))
  const maxLeft = Math.max(margin, window.innerWidth - cardWidth - margin)
  const left = Math.min(Math.max(margin, rect.left), maxLeft)
  const estimatedHeight = 250
  const preferBelow = rect.bottom + estimatedHeight <= window.innerHeight || rect.top < estimatedHeight
  const top = preferBelow
    ? Math.min(rect.bottom + 8, Math.max(margin, window.innerHeight - 160))
    : Math.max(margin, rect.top - estimatedHeight - 8)
  return { top, left }
}

function cardSupportsNativePopover(card: HTMLDivElement): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover') &&
    typeof card.showPopover === 'function' &&
    typeof card.hidePopover === 'function'
  )
}

export function usePlayerHovercard() {
  const hovercardId = useId()
  const hovercardRef = useRef<HTMLDivElement | null>(null)
  const [hoveredTarget, setHoveredTarget] = useState<HoveredPlayerTarget | null>(null)
  const [fallbackPosition, setFallbackPosition] = useState<{ top: number; left: number } | null>(null)

  const hoveredTargetRef = useRef<HoveredPlayerTarget | null>(null)
  const pinnedTriggerKeyRef = useRef<string | null>(null)
  const isReanchoringRef = useRef(false)
  const openTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const prefetchTimerRef = useRef<number | null>(null)

  const supportsAnchorPos =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('position-area: block-end')

  useEffect(() => {
    hoveredTargetRef.current = hoveredTarget
  }, [hoveredTarget])

  const clearHoverTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current)
      prefetchTimerRef.current = null
    }
  }, [])

  const closeHovercard = useCallback(() => {
    clearHoverTimers()
    pinnedTriggerKeyRef.current = null
    setHoveredTarget(null)
    setFallbackPosition(null)
    const card = hovercardRef.current
    if (!card) {
      return
    }
    if (cardSupportsNativePopover(card)) {
      if (card.matches(':popover-open')) {
        try {
          card.hidePopover()
        } catch {
          // Ignore if already closed.
        }
      }
    }
    card.classList.remove(':popover-open')
  }, [clearHoverTimers])

  const openHovercard = useCallback(
    (target: HoveredPlayerTarget, triggerEl: HTMLElement) => {
      const card = hovercardRef.current
      if (!card) {
        return
      }
      setHoveredTarget(target)
      void fetchPlayerProfile(target.player, target.eventName, target.partnerId)

      const isCompactViewport = typeof window !== 'undefined' && window.innerWidth <= 640
      const useAnchorPos = supportsAnchorPos && !isCompactViewport

      if (cardSupportsNativePopover(card)) {
        isReanchoringRef.current = true
        try {
          if (card.matches(':popover-open')) {
            card.hidePopover()
          }
          if (useAnchorPos) {
            setFallbackPosition(null)
            ;(card as HTMLElement & { showPopover: (opts?: { source?: HTMLElement }) => void }).showPopover({
              source: triggerEl,
            })
          } else {
            setFallbackPosition(computeFallbackPosition(triggerEl))
            card.showPopover()
          }
        } catch {
          setFallbackPosition(computeFallbackPosition(triggerEl))
          try {
            if (!card.matches(':popover-open')) {
              card.showPopover()
            }
          } catch {
            card.classList.add(':popover-open')
          }
        } finally {
          window.setTimeout(() => {
            isReanchoringRef.current = false
          }, 0)
        }
      } else {
        setFallbackPosition(computeFallbackPosition(triggerEl))
        card.classList.add(':popover-open')
      }
    },
    [supportsAnchorPos],
  )

  useEffect(() => {
    const card = hovercardRef.current
    if (!card) {
      return
    }
    const handleToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent
      if (toggleEvent.newState === 'closed' && !isReanchoringRef.current) {
        pinnedTriggerKeyRef.current = null
        setHoveredTarget(null)
        setFallbackPosition(null)
      }
    }
    card.addEventListener('toggle', handleToggle)
    return () => {
      card.removeEventListener('toggle', handleToggle)
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && hoveredTargetRef.current) {
        closeHovercard()
      }
    }
    const handlePointerDown = (event: PointerEvent) => {
      const card = hovercardRef.current
      if (!hoveredTargetRef.current || !card) {
        return
      }
      if (cardSupportsNativePopover(card)) {
        return
      }
      const targetNode = event.target as Node | null
      if (targetNode && card.contains(targetNode)) {
        return
      }
      if (targetNode instanceof Element && targetNode.closest('.player-trigger')) {
        return
      }
      closeHovercard()
    }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [closeHovercard])

  useEffect(() => () => clearHoverTimers(), [clearHoverTimers])

  const handleTriggerPointerEnter = useCallback(
    (target: HoveredPlayerTarget, el: HTMLElement, pointerType: string) => {
      if (pointerType !== 'mouse') {
        return
      }
      if (pinnedTriggerKeyRef.current !== null) {
        return
      }
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current)
      }
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null
        void fetchPlayerProfile(target.player, target.eventName, target.partnerId)
      }, 80)

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current)
      }
      const delay = hoveredTargetRef.current ? 40 : 160
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null
        openHovercard(target, el)
      }, delay)
    },
    [openHovercard],
  )

  const handleTriggerPointerLeave = useCallback(
    (triggerKey: string, pointerType: string) => {
      if (pointerType !== 'mouse') {
        return
      }
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current)
        prefetchTimerRef.current = null
      }
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current)
        openTimerRef.current = null
      }
      if (pinnedTriggerKeyRef.current !== null) {
        return
      }
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null
        if (hoveredTargetRef.current?.triggerKey === triggerKey && pinnedTriggerKeyRef.current === null) {
          closeHovercard()
        }
      }, 180)
    },
    [closeHovercard],
  )

  const handleTriggerClick = useCallback(
    (target: HoveredPlayerTarget, el: HTMLElement) => {
      clearHoverTimers()
      if (
        pinnedTriggerKeyRef.current === target.triggerKey &&
        hoveredTargetRef.current?.triggerKey === target.triggerKey
      ) {
        closeHovercard()
        return
      }
      pinnedTriggerKeyRef.current = target.triggerKey
      openHovercard(target, el)
    },
    [clearHoverTimers, closeHovercard, openHovercard],
  )

  const handleHovercardMouseEnter = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const handleHovercardMouseLeave = useCallback(() => {
    if (pinnedTriggerKeyRef.current !== null) {
      return
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      if (pinnedTriggerKeyRef.current === null) {
        closeHovercard()
      }
    }, 180)
  }, [closeHovercard])

  return {
    hovercardId,
    hovercardRef,
    hoveredTarget,
    fallbackPosition,
    handleTriggerPointerEnter,
    handleTriggerPointerLeave,
    handleTriggerClick,
    handleHovercardMouseEnter,
    handleHovercardMouseLeave,
    handleCloseCard: closeHovercard,
  }
}
