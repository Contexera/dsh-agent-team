import { useCallback, useLayoutEffect, useRef } from 'react'

const BOTTOM_MARGIN_PX = 48
const POSITION_EPSILON_PX = 0.5

interface Anchor {
  readonly messageRef: string
  readonly top: number
  readonly scrollTop: number
}

export interface TimelineScroll {
  readonly ref: React.RefObject<HTMLElement | null>
  onScroll: () => void
  isPinned: () => boolean
  scrollToBottom: () => void
}

function messageTop(element: HTMLElement, message: HTMLElement): number {
  return message.getBoundingClientRect().top - element.getBoundingClientRect().top
}

/**
 * Binary-search the first Message row intersecting the viewport. Timeline rows
 * sit in vertical document order, so O(log N) rect reads replace scanning every
 * off-screen Message above the fold on each scroll frame.
 */
function captureVisibleAnchor(element: HTMLElement): Anchor | undefined {
  const messages = element.querySelectorAll<HTMLElement>('[data-message-ref]')
  const count = messages.length
  if (count === 0) return undefined
  const viewportTop = element.getBoundingClientRect().top
  const viewportBottom = viewportTop + element.clientHeight
  const scrollTop = element.scrollTop
  let low = 0
  let high = count
  while (low < high) {
    const mid = (low + high) >>> 1
    if (messages[mid]!.getBoundingClientRect().bottom <= viewportTop) low = mid + 1
    else high = mid
  }
  let partial: { readonly message: HTMLElement; readonly top: number } | undefined
  for (let index = low; index < count; index += 1) {
    const message = messages[index]!
    const box = message.getBoundingClientRect()
    if (box.top >= viewportBottom) break
    if (box.bottom <= viewportTop) continue
    const offsetTop = box.top - viewportTop
    if (box.top >= viewportTop) {
      const ref = message.getAttribute('data-message-ref')
      return ref === null ? undefined : { messageRef: ref, top: offsetTop, scrollTop }
    }
    partial ??= { message, top: offsetTop }
  }
  if (partial === undefined) return undefined
  const ref = partial.message.getAttribute('data-message-ref')
  return ref === null ? undefined : { messageRef: ref, top: partial.top, scrollTop }
}

function messageByRef(element: HTMLElement, messageRef: string): HTMLElement | undefined {
  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(messageRef)
    : messageRef.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
  try {
    return element.querySelector<HTMLElement>(`[data-message-ref="${escaped}"]`) ?? undefined
  } catch {
    for (const message of element.querySelectorAll<HTMLElement>('[data-message-ref]')) {
      if (message.getAttribute('data-message-ref') === messageRef) return message
    }
    return undefined
  }
}

/** Shared by Project and Thread: follow new facts only while pinned to the bottom, and hold one visible Message at the same viewport offset when content changes. The content key must change whenever rendered facts change. */
export function useTimelineScroll(contentKey: string): TimelineScroll {
  const ref = useRef<HTMLElement>(null)
  const pinnedRef = useRef(true)
  const anchorRef = useRef<Anchor>(undefined)
  const correctedTop = useRef<number>(undefined)
  const scrollFrameRef = useRef<number>(undefined)

  // A scroll event for a component-owned write may arrive after content grows. Remember an actual
  // position change so that stale event cannot be mistaken for the reader leaving the tail.
  const writeScrollTop = useCallback((element: HTMLElement, top: number): void => {
    const previousTop = element.scrollTop
    element.scrollTop = top
    if (Math.abs(element.scrollTop - previousTop) >= POSITION_EPSILON_PX) correctedTop.current = element.scrollTop
  }, [])

  const captureAnchor = useCallback(() => {
    const element = ref.current
    if (element === null) return
    anchorRef.current = captureVisibleAnchor(element)
  }, [])

  const preserveAnchor = useCallback(() => {
    const element = ref.current
    if (element === null) return
    if (pinnedRef.current) {
      anchorRef.current = undefined
      writeScrollTop(element, element.scrollHeight)
      return
    }
    const anchor = anchorRef.current
    const message = anchor === undefined ? undefined : messageByRef(element, anchor.messageRef)
    if (anchor !== undefined && message !== undefined) {
      const delta = messageTop(element, message) - anchor.top
      // A change below the anchor increases the total height but does not move this row.
      if (Math.abs(delta) < POSITION_EPSILON_PX) return
      const target = element.scrollTop + delta
      writeScrollTop(element, target)
      // A single page can commit before its images finish. Keep the same
      // anchor through all of those layouts unless a scroll bound stops us.
      if (Math.abs(element.scrollTop - target) < POSITION_EPSILON_PX) {
        anchorRef.current = { messageRef: anchor.messageRef, top: anchor.top, scrollTop: element.scrollTop }
        return
      }
    }
    captureAnchor()
  }, [captureAnchor, writeScrollTop])

  const onScroll = useCallback(() => {
    const element = ref.current
    if (element === null) return
    const corrected = correctedTop.current
    correctedTop.current = undefined
    if (corrected !== undefined && Math.abs(element.scrollTop - corrected) < POSITION_EPSILON_PX) return
    const wasPinned = pinnedRef.current
    pinnedRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < BOTTOM_MARGIN_PX
    if (pinnedRef.current) {
      anchorRef.current = undefined
      if (scrollFrameRef.current !== undefined) {
        cancelAnimationFrame(scrollFrameRef.current)
        scrollFrameRef.current = undefined
      }
      return
    }
    // Capture synchronously on the transition off the tail so an immediate
    // layout change has an anchor; coalesce rapid scroll bursts onto one frame
    // while shifting the existing anchor's expected offset in O(1) so a fact
    // arriving before the frame never pulls scrollTop back to an older position.
    const existing = anchorRef.current
    if (wasPinned || existing === undefined) {
      captureAnchor()
      return
    }
    const scrollDelta = element.scrollTop - existing.scrollTop
    if (scrollDelta !== 0) {
      anchorRef.current = {
        messageRef: existing.messageRef,
        top: existing.top - scrollDelta,
        scrollTop: element.scrollTop,
      }
    }
    if (scrollFrameRef.current === undefined) {
      scrollFrameRef.current = requestAnimationFrame(() => {
        scrollFrameRef.current = undefined
        if (!pinnedRef.current) captureAnchor()
      })
    }
  }, [captureAnchor])

  const scrollToBottom = useCallback(() => {
    const element = ref.current
    pinnedRef.current = true
    anchorRef.current = undefined
    if (scrollFrameRef.current !== undefined) {
      cancelAnimationFrame(scrollFrameRef.current)
      scrollFrameRef.current = undefined
    }
    if (element === null) return
    writeScrollTop(element, element.scrollHeight)
  }, [writeScrollTop])

  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return
    // This hook preserves the same Message itself. Leaving Chromium's native
    // anchoring enabled creates two scroll owners and can double-count a
    // layout change before the next measurement sees the final scrollTop.
    const previousOverflowAnchor = element.style.getPropertyValue('overflow-anchor')
    element.style.setProperty('overflow-anchor', 'none')
    let frame: number | undefined
    const onLoad = (event: Event): void => {
      if (!(event.target instanceof HTMLImageElement)) return
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        frame = undefined
        preserveAnchor()
      })
    }
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(preserveAnchor)
    resizeObserver?.observe(element)
    const content = element.firstElementChild
    if (content !== null) resizeObserver?.observe(content)
    // Pagination can remount a message run and its images. Capture image loads
    // on the timeline so the second layout change cannot be missed.
    element.addEventListener('load', onLoad, true)
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      if (scrollFrameRef.current !== undefined) {
        cancelAnimationFrame(scrollFrameRef.current)
        scrollFrameRef.current = undefined
      }
      resizeObserver?.disconnect()
      element.removeEventListener('load', onLoad, true)
      if (previousOverflowAnchor === '') element.style.removeProperty('overflow-anchor')
      else element.style.setProperty('overflow-anchor', previousOverflowAnchor)
    }
    // The contentKey dependency is load-bearing: the observed content node is
    // `firstElementChild`, and a timeline without a stable wrapper (the Project
    // panel's `.panelBody`) swaps that node when its projection arrives, so the
    // observer must be rebuilt or it keeps watching a detached placeholder.
  }, [contentKey, preserveAnchor])

  useLayoutEffect(() => {
    preserveAnchor()
  }, [contentKey, preserveAnchor])

  return { ref, onScroll, isPinned: () => pinnedRef.current, scrollToBottom }
}
