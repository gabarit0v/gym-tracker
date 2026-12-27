import { useLayoutEffect, useRef, type RefObject } from 'react'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Short tick on Android. iPhone does not let web apps vibrate, there the animation does the job. */
export const haptic = (ms = 8) => {
  navigator.vibrate?.(ms)
}

/** Quick scale bump, e.g. when a number was changed by the app and not by typing. */
export function bump(el: HTMLElement | null, scale = 1.12) {
  if (!el?.animate || reducedMotion()) return
  el.animate([{ transform: 'scale(1)' }, { transform: `scale(${scale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })
}

/**
 * Lets an element animate out after React has already removed it.
 * React drops the node, we put the same node back for a moment, play `leave` and delete it.
 * So callers just stop rendering the component, no "closing" state is needed anywhere.
 */
export function useLeave(ref: RefObject<HTMLElement | null>, leave: (node: HTMLElement) => Animation | undefined) {
  useLayoutEffect(() => {
    const node = ref.current
    return () => {
      const scroller = node?.matches('[data-scroll]') ? node : node?.querySelector<HTMLElement>('[data-scroll]')
      const top = scroller?.scrollTop ?? 0
      // an element from the normal page flow is pinned to where it was on screen
      const box = node && getComputedStyle(node).position !== 'fixed' ? node.getBoundingClientRect() : null
      // runs after React finished updating the page and before the next frame is drawn
      queueMicrotask(() => {
        if (!node || node.isConnected || reducedMotion() || !node.animate) return
        node.style.pointerEvents = 'none'
        node.inert = true
        if (box) Object.assign(node.style, { position: 'fixed', zIndex: '40', margin: '0', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` })
        document.body.appendChild(node)
        if (scroller) scroller.scrollTop = top // the browser forgets it for removed nodes
        const done = () => node.remove()
        const a = leave(node)
        // the timer is a safety net: a page in the background may never finish the animation
        setTimeout(done, 700)
        if (a) a.finished.then(done, done)
        else done()
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/**
 * Smooth reordering: when `dep` changes, every child marked with data-flip glides
 * from its previous position to the new one instead of jumping.
 */
export function useFlip(ref: RefObject<HTMLElement | null>, dep: string | undefined) {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    if (dep === undefined) return
    const next = new Map<string, number>()
    ref.current?.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const id = el.dataset.flip!
      const was = tops.current.get(id)
      next.set(id, el.offsetTop)
      if (was === undefined || was === el.offsetTop || reducedMotion()) return
      el.animate?.([{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' })
    })
    tops.current = next
  }, [ref, dep])
}
