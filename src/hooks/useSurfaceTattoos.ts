import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { ThreeEvent, useThree } from '@react-three/fiber'
import type { OrbitControls } from 'three-stdlib'
import type { Mesh } from 'three'
import type { SceneCaptureState, TattooAnchor, TattooStamp } from '../types'
import { createTattooAtlas, renderTattooAtlas, TATTOO_CAPACITY } from '../utils/faceArtCanvas'
import {
  createTattooUniforms,
  mirrorTattooAnchor,
  presetTattooAnchor,
  surfaceAnchor,
  tattooHitDistance,
  writeTattooProjection,
} from '../utils/surfaceTattoos'

interface TattooDrag {
  pointerId: number
  id: string
  mirrored: boolean
  anchor: TattooAnchor
  moved: boolean
}

export function useSurfaceTattoos({
  skin, atlas, tattoos, uniforms, selectedId, editing, enabled, captureRef, onSelect, onMove,
}: {
  skin: Mesh | null
  atlas: ReturnType<typeof createTattooAtlas>
  tattoos: TattooStamp[]
  uniforms: ReturnType<typeof createTattooUniforms>
  selectedId: string | null
  editing: boolean
  enabled: boolean
  captureRef: React.MutableRefObject<SceneCaptureState>
  onSelect: (id: string | null) => void
  onMove: (id: string, anchor: TattooAnchor) => void
}) {
  const controls = useThree((state) => state.controls) as OrbitControls | null
  const drag = useRef<TattooDrag | null>(null)
  const hovered = useRef<Pick<TattooDrag, 'id' | 'mirrored'> | null>(null)
  const previousAtlas = useRef('')
  const neutralSkin = useMemo(() => {
    if (!skin) return null
    const neutral = skin.clone(false)
    neutral.morphTargetInfluences?.fill(0)
    neutral.updateMatrixWorld(true)
    return neutral
  }, [skin])
  const placements = useMemo(() => tattoos.slice(0, TATTOO_CAPACITY).map((stamp) => ({
    stamp,
    anchor: stamp.anchor ?? (neutralSkin ? presetTattooAnchor(neutralSkin, stamp) : null),
  })), [tattoos, neutralSkin])

  useEffect(() => {
    const motifSignature = JSON.stringify(tattoos.map(({ kind, color }) => [kind, color]))
    if (previousAtlas.current === motifSignature) return
    previousAtlas.current = motifSignature
    renderTattooAtlas(atlas, tattoos)
  }, [atlas, tattoos])

  const sync = useCallback(() => {
    const hover = enabled && !drag.current && !captureRef.current.hideTattooGizmo ? hovered.current : null
    uniforms.uTattooCount.value = 0
    placements.forEach(({ stamp, anchor }, tile) => {
      const moving = drag.current?.id === stamp.id ? drag.current : null
      const placement = moving?.anchor ?? anchor
      if (!placement) return
      const highlight = hover?.id === stamp.id ? 0.5 : 0
      writeTattooProjection(uniforms, stamp, placement, tile, false, hover?.mirrored ? 0 : highlight)
      if (stamp.mirrored && Math.abs(placement.position[0]) > 0.035) {
        writeTattooProjection(uniforms, stamp, mirrorTattooAnchor(placement), tile, true, hover?.mirrored ? highlight : 0)
      }
    })
  }, [enabled, placements, captureRef, uniforms])

  useLayoutEffect(() => {
    if (!enabled || !placements.length) hovered.current = null
    captureRef.current.refreshTattooGizmo = sync
    sync()
    return () => {
      if (captureRef.current.refreshTattooGizmo === sync) {
        delete captureRef.current.refreshTattooGizmo
      }
    }
  }, [captureRef, enabled, placements.length, sync])

  useEffect(() => {
    const finish = (event: PointerEvent) => {
      const current = drag.current
      if (!current || current.pointerId !== event.pointerId) return
      drag.current = null
      if (current.moved || event.type !== 'pointerup') hovered.current = null
      if (controls) controls.enabled = true
      document.body.style.cursor = ''
      if (event.type === 'pointerup' && current.moved) {
        onMove(current.id, current.anchor)
      }
      sync()
    }
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('lostpointercapture', finish)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('lostpointercapture', finish)
    }
  }, [controls, onMove, sync])

  useEffect(() => () => {
    if (drag.current && controls) controls.enabled = true
    document.body.style.cursor = ''
  }, [controls])

  const hitStamp = (surface: TattooAnchor) => {
    let match: { id: string; anchor: TattooAnchor; mirrored: boolean; distance: number } | null = null
    for (const { stamp, anchor } of placements) {
      if (!anchor) continue
      const mirror = stamp.mirrored && Math.abs(anchor.position[0]) > 0.035
      for (const mirrored of mirror ? [false, true] : [false]) {
        const distance = tattooHitDistance(surface, mirrored ? mirrorTattooAnchor(anchor) : anchor)
        if (distance < 0.11 * stamp.size && (!match || distance < match.distance)) {
          match = { id: stamp.id, anchor, mirrored, distance }
        }
      }
    }
    return match
  }

  const anchorFromEvent = (event: ThreeEvent<PointerEvent>) => {
    const hit = event.intersections[0]
    return hit?.object === skin ? surfaceAnchor(hit) : null
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!enabled || drag.current || !placements.length || !event.isPrimary || event.button !== 0) return
    const surface = anchorFromEvent(event)
    if (!surface) return
    const hit = hitStamp(surface)
    const id = hit?.id ?? (editing ? selectedId ?? placements[placements.length - 1]?.stamp.id : null)
    if (!id) return

    event.stopPropagation()
    if (controls) controls.enabled = false
    const capture = event.target as (EventTarget & Pick<Element, 'setPointerCapture'>) | null
    capture?.setPointerCapture(event.pointerId)
    drag.current = {
      pointerId: event.pointerId,
      id,
      mirrored: hit?.mirrored ?? false,
      anchor: hit?.anchor ?? surface,
      moved: !hit,
    }
    onSelect(id)
    document.body.style.cursor = 'grabbing'
    sync()
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (!enabled || !placements.length) return
    const surface = anchorFromEvent(event)
    const current = drag.current
    if (current) {
      if (!surface || current.pointerId !== event.pointerId) return
      event.stopPropagation()
      current.anchor = current.mirrored ? mirrorTattooAnchor(surface) : surface
      current.moved = true
      sync()
      return
    }
    if (event.pointerType !== 'mouse') return
    const hit = surface ? hitStamp(surface) : null
    if (hovered.current?.id !== hit?.id || hovered.current?.mirrored !== hit?.mirrored) {
      hovered.current = hit
      sync()
    }
    document.body.style.cursor = hit || (surface && editing) ? 'grab' : ''
  }

  const onPointerOut = () => {
    if (drag.current) return
    document.body.style.cursor = ''
    if (hovered.current !== null) {
      hovered.current = null
      sync()
    }
  }

  return enabled && placements.length > 0 ? { onPointerDown, onPointerMove, onPointerOut } : {}
}
