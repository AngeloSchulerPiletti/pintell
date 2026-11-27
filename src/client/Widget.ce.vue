<script setup lang="ts">
import type { Shots } from './capture'
import type { BridgeToBrowser, ClientConfig, CommentStatus, PintellComment, PintellElement, PintellSettings, SessionInfo } from '../shared/types'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { DEFAULT_ACCENT, DEFAULT_BACKGROUND, DEFAULT_PORT } from '../shared/constants'
import { captureShots } from './capture'
import { describeElement, findElement, inspectElement } from './inspect'
import { altClickLabel, listenShortcuts, toggleLabel } from './shortcuts'
import { connectBridge } from './socket'

interface Draft {
  element: PintellElement
  target: Element
  x: number
  y: number
  shots: Promise<Shots | null>
}

interface Pin {
  comment: PintellComment
  number: number
  x: number
  y: number
}

const props = defineProps<{ config: ClientConfig }>()

const STATUS_LABEL: Record<CommentStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  seen: 'Claude is on it',
  done: 'Done',
}

const LAUNCHER_SIZE = 48
const host = shallowRef<HTMLElement | null>(null)
const accent = computed(() => props.config.accent ?? DEFAULT_ACCENT)
const background = computed(() => props.config.background ?? DEFAULT_BACKGROUND)
const port = computed(() => props.config.port ?? DEFAULT_PORT)
const rootKey = computed(() => `pintell:${props.config.root ?? location.host}`)

const visible = ref(sessionStorage.getItem('pintell:visible') === '1')
const panelOpen = ref(true)
const view = ref<'list' | 'settings'>('list')
const scope = ref<'page' | 'all'>('page')
const connected = ref(false)
const sessions = ref<SessionInfo[]>([])
const sessionId = ref<string | null>(null)
const sessionMenu = ref(false)
const comments = ref<PintellComment[]>([])
const settings = ref<PintellSettings>({ deleteOnSessionEnd: true, wakeOnSend: true, screenshots: true })
const picking = ref(false)
const hover = shallowRef<{ rect: DOMRect, label: string } | null>(null)
const draft = shallowRef<Draft | null>(null)
const draftText = ref('')
const saving = ref(false)
const pins = shallowRef<Pin[]>([])
const activeId = ref<string | null>(null)
const toast = ref<string | null>(null)
const draftInput = ref<HTMLTextAreaElement>()
const rootEl = ref<HTMLElement>()
const currentPath = ref(location.pathname)

const launcher = reactive(loadLauncher())
const dragging = reactive({ active: false, moved: false, startX: 0, startY: 0, x: 0, y: 0 })

function loadLauncher(): { side: 'left' | 'right', y: number } {
  try {
    const saved = JSON.parse(localStorage.getItem('pintell:launcher') ?? '')
    if (saved.side === 'left' || saved.side === 'right')
      return { side: saved.side, y: Number(saved.y) || window.innerHeight - 80 }
  }
  catch {}
  return { side: 'right', y: window.innerHeight - LAUNCHER_SIZE - 24 }
}

const launcherStyle = computed(() => {
  if (dragging.active && dragging.moved)
    return { left: `${dragging.x}px`, top: `${dragging.y}px` }
  const y = Math.min(Math.max(16, launcher.y), window.innerHeight - LAUNCHER_SIZE - 16)
  return launcher.side === 'left' ? { left: '24px', top: `${y}px` } : { right: '24px', top: `${y}px` }
})

const panelStyle = computed(() => {
  const side = launcher.side === 'left' ? { left: '24px' } : { right: '24px' }
  const y = Math.min(Math.max(16, launcher.y), window.innerHeight - LAUNCHER_SIZE - 16)
  if (y > window.innerHeight / 2)
    return { ...side, bottom: `${window.innerHeight - y + 8}px` }
  return { ...side, top: `${y + LAUNCHER_SIZE + 8}px` }
})

const session = computed(() => sessions.value.find(item => item.id === sessionId.value) ?? null)
const drafts = computed(() => comments.value.filter(comment => comment.status === 'draft'))
const numbered = computed(() => new Map(comments.value.map((comment, index) => [comment.id, index + 1])))
const shownComments = computed(() => scope.value === 'all' ? comments.value : comments.value.filter(comment => comment.path === currentPath.value))
const badge = computed(() => drafts.value.length || comments.value.filter(comment => comment.status !== 'done').length)

let bridge: ReturnType<typeof connectBridge> | null = null
let openRequest: string | null = null

function sessionName(item: SessionInfo) {
  return item.title || folderName(item.cwd)
}

function folderName(path: string) {
  return path.split('/').filter(Boolean).pop() ?? path
}

function ago(value: string) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000)
  if (seconds < 60)
    return 'just now'
  if (seconds < 3600)
    return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400)
    return `${Math.floor(seconds / 3600)}h ago`
  return `${Math.floor(seconds / 86400)}d ago`
}

function shotUrl(comment: PintellComment, kind: 'element' | 'viewport') {
  const name = comment.screenshots[kind]
  if (!name)
    return null
  return `http://127.0.0.1:${port.value}/shots/${comment.sessionId}/${name}?token=${encodeURIComponent(props.config.token)}`
}

function openShot(comment: PintellComment) {
  const url = shotUrl(comment, 'viewport') ?? shotUrl(comment, 'element')
  if (url)
    window.open(url, '_blank', 'noopener')
}

function pickDefaultSession(list: SessionInfo[]) {
  if (openRequest && list.some(item => item.id === openRequest))
    return openRequest
  const remembered = localStorage.getItem(`${rootKey.value}:session`)
  if (remembered && list.some(item => item.id === remembered))
    return remembered
  const root = props.config.root
  const matching = root ? list.filter(item => root.startsWith(item.cwd) || item.cwd.startsWith(root)) : []
  const pool = matching.length ? matching : list
  return [...pool].sort((a, b) => b.lastActive.localeCompare(a.lastActive))[0]?.id ?? null
}

function selectSession(id: string, moveDrafts = true) {
  sessionMenu.value = false
  if (id === sessionId.value)
    return
  const previous = sessionId.value
  if (moveDrafts && previous && drafts.value.length)
    bridge?.send({ type: 'move', from: previous, to: id })
  sessionId.value = id
  localStorage.setItem(`${rootKey.value}:session`, id)
}

watch(sessionId, (id) => {
  comments.value = []
  if (id)
    bridge?.send({ type: 'subscribe', sessionId: id })
})

function onBridgeMessage(message: BridgeToBrowser) {
  if (message.type === 'sessions') {
    sessions.value = message.sessions
    if (!sessionId.value || !message.sessions.some(item => item.id === sessionId.value))
      sessionId.value = pickDefaultSession(message.sessions)
  }
  else if (message.type === 'comments' && message.sessionId === sessionId.value) {
    comments.value = message.comments
    settings.value = message.settings
    nextTick(updatePins)
  }
  else if (message.type === 'open') {
    openRequest = message.sessionId
    if (message.sessionId && sessions.value.some(item => item.id === message.sessionId))
      selectSession(message.sessionId)
    show()
  }
  else if (message.type === 'woken' && message.sessionId === sessionId.value) {
    showToast(message.via === 'none'
      ? 'Sent. Claude will read them with your next message in the terminal.'
      : 'Claude is reading your comments.')
  }
  else if (message.type === 'error') {
    showToast(message.message)
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
function showToast(text: string) {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), 4000)
}

function show() {
  visible.value = true
  panelOpen.value = true
}

function hide() {
  stopPicking()
  draft.value = null
  visible.value = false
}

function toggle() {
  if (visible.value)
    hide()
  else
    show()
}

watch(visible, value => sessionStorage.setItem('pintell:visible', value ? '1' : '0'))

function isOwn(event: Event) {
  return !!host.value && event.composedPath().includes(host.value)
}

function targetAt(x: number, y: number) {
  const element = document.elementFromPoint(x, y)
  return element && element !== host.value ? element : null
}

function onPickMove(event: PointerEvent) {
  const target = targetAt(event.clientX, event.clientY)
  hover.value = target ? { rect: target.getBoundingClientRect(), label: describeElement(target).label } : null
}

function swallow(event: Event) {
  if (isOwn(event))
    return
  event.preventDefault()
  event.stopPropagation()
}

function onPickClick(event: MouseEvent) {
  if (isOwn(event))
    return
  swallow(event)
  const target = targetAt(event.clientX, event.clientY)
  stopPicking()
  if (target)
    startDraft(target, event.clientX, event.clientY)
}

const PICK_SWALLOW = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'contextmenu'] as const

function startPicking() {
  draft.value = null
  show()
  picking.value = true
  window.addEventListener('pointermove', onPickMove, true)
  window.addEventListener('click', onPickClick, true)
  PICK_SWALLOW.forEach(name => window.addEventListener(name, swallow, true))
}

function stopPicking() {
  picking.value = false
  hover.value = null
  window.removeEventListener('pointermove', onPickMove, true)
  window.removeEventListener('click', onPickClick, true)
  PICK_SWALLOW.forEach(name => window.removeEventListener(name, swallow, true))
}

function startDraft(target: Element, clientX: number, clientY: number) {
  show()
  const element = inspectElement(target, clientX, clientY, props.config.root)
  draft.value = {
    element,
    target,
    x: Math.min(Math.max(16, clientX - 160), window.innerWidth - 336),
    y: clientY + 16 + 208 > window.innerHeight ? Math.max(16, clientY - 16 - 208) : clientY + 16,
    shots: settings.value.screenshots && host.value
      ? captureShots(target, host.value, accent.value).catch((error) => {
          console.warn('[pintell] screenshot failed', error)
          return null
        })
      : Promise.resolve(null),
  }
  draftText.value = ''
  nextTick(() => draftInput.value?.focus())
}

async function saveDraft() {
  const current = draft.value
  if (!current || !draftText.value.trim() || !sessionId.value || saving.value)
    return
  saving.value = true
  try {
    const shots = await current.shots
    bridge?.send({
      type: 'add',
      sessionId: sessionId.value,
      shots: shots ?? undefined,
      comment: {
        url: location.href,
        path: location.pathname,
        pageTitle: document.title,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
        colorScheme: document.documentElement.classList.contains('dark') || matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
        element: current.element,
        text: draftText.value.trim(),
      },
    })
    draft.value = null
    panelOpen.value = true
    view.value = 'list'
  }
  finally {
    saving.value = false
  }
}

function remove(comment: PintellComment) {
  if (sessionId.value)
    bridge?.send({ type: 'delete', sessionId: sessionId.value, id: comment.id })
}

function sendAll() {
  if (sessionId.value && drafts.value.length)
    bridge?.send({ type: 'send', sessionId: sessionId.value, wake: settings.value.wakeOnSend })
  if (!settings.value.wakeOnSend)
    showToast('Sent. Press the bolt when you want Claude to read them.')
}

function wake() {
  if (sessionId.value)
    bridge?.send({ type: 'wake', sessionId: sessionId.value })
}

function setSetting(key: keyof PintellSettings, value: boolean) {
  settings.value = { ...settings.value, [key]: value }
  if (sessionId.value)
    bridge?.send({ type: 'settings', sessionId: sessionId.value, settings: { [key]: value } })
}

function locate(comment: PintellComment) {
  activeId.value = comment.id
  if (comment.path !== location.pathname) {
    location.href = comment.url
    return
  }
  findElement(comment.element)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function updatePins() {
  currentPath.value = location.pathname
  if (!visible.value) {
    pins.value = []
    return
  }
  pins.value = comments.value.filter(comment => comment.path === location.pathname).flatMap((comment) => {
    const element = findElement(comment.element)
    if (!element)
      return []
    const rect = element.getBoundingClientRect()
    if (!rect.width && !rect.height)
      return []
    return [{
      comment,
      number: numbered.value.get(comment.id) ?? 0,
      x: rect.left + rect.width * comment.element.offsetX,
      y: rect.top + rect.height * comment.element.offsetY,
    }]
  })
}

function onPinClick(pin: Pin) {
  activeId.value = pin.comment.id
  panelOpen.value = true
  view.value = 'list'
  nextTick(() => host.value?.shadowRoot?.querySelector(`[data-comment="${pin.comment.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}

function onAltClick(event: MouseEvent) {
  if (props.config.shortcuts?.altClick === false || !event.altKey || picking.value || isOwn(event))
    return
  swallow(event)
  const target = targetAt(event.clientX, event.clientY)
  if (target)
    startDraft(target, event.clientX, event.clientY)
}

function onLauncherDown(event: PointerEvent) {
  dragging.active = true
  dragging.moved = false
  dragging.startX = event.clientX
  dragging.startY = event.clientY
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onLauncherMove(event: PointerEvent) {
  if (!dragging.active)
    return
  if (!dragging.moved && Math.hypot(event.clientX - dragging.startX, event.clientY - dragging.startY) < 4)
    return
  dragging.moved = true
  dragging.x = event.clientX - LAUNCHER_SIZE / 2
  dragging.y = event.clientY - LAUNCHER_SIZE / 2
}

function onLauncherUp(event: PointerEvent) {
  if (!dragging.active)
    return
  dragging.active = false
  if (!dragging.moved) {
    panelOpen.value = !panelOpen.value
    return
  }
  launcher.side = event.clientX < window.innerWidth / 2 ? 'left' : 'right'
  launcher.y = Math.min(Math.max(16, event.clientY - LAUNCHER_SIZE / 2), window.innerHeight - LAUNCHER_SIZE - 16)
  localStorage.setItem('pintell:launcher', JSON.stringify(launcher))
}

let stopShortcuts: (() => void) | undefined
let pinTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  const rootNode = rootEl.value?.getRootNode()
  host.value = rootNode instanceof ShadowRoot ? rootNode.host as HTMLElement : null
  bridge = connectBridge({ port: props.config.port, token: props.config.token, root: props.config.root, onMessage: onBridgeMessage, onStatus: value => (connected.value = value) })
  stopShortcuts = listenShortcuts(props.config.shortcuts ?? {}, {
    toggle,
    pick: () => (picking.value ? stopPicking() : startPicking()),
    escape: () => {
      if (picking.value)
        stopPicking()
      else if (draft.value)
        draft.value = null
      else if (sessionMenu.value)
        sessionMenu.value = false
    },
  })
  window.addEventListener('click', onAltClick, true)
  window.addEventListener('scroll', updatePins, { passive: true, capture: true })
  window.addEventListener('resize', updatePins)
  pinTimer = setInterval(updatePins, 500)
  ;(window as any).pintell = { open: show, close: hide, toggle, comment: startPicking }
})

onBeforeUnmount(() => {
  stopPicking()
  stopShortcuts?.()
  bridge?.close()
  clearInterval(pinTimer)
  window.removeEventListener('click', onAltClick, true)
  window.removeEventListener('scroll', updatePins, { capture: true })
  window.removeEventListener('resize', updatePins)
  delete (window as any).pintell
})

watch([visible, comments], () => nextTick(updatePins))
</script>

<template>
  <div
    ref="rootEl"
    class="pt"
    :style="{ '--accent': accent, '--bg': background }"
  >
    <div
      v-if="picking"
      class="pt-picker"
    >
      <div
        v-if="hover"
        class="pt-outline"
        :style="{ left: `${hover.rect.left}px`, top: `${hover.rect.top}px`, width: `${hover.rect.width}px`, height: `${hover.rect.height}px` }"
      >
        <span
          class="pt-outline-label"
          :class="{ 'pt-outline-label-inside': hover.rect.top < 32 }"
        >{{ hover.label }} <em>{{ Math.round(hover.rect.width) }}×{{ Math.round(hover.rect.height) }}</em></span>
      </div>
      <div class="pt-hint">
        Click what you want to comment on <span class="pt-key">Esc</span> to cancel
      </div>
    </div>

    <template v-if="visible">
      <button
        v-for="pin in pins"
        :key="pin.comment.id"
        type="button"
        class="pt-pin"
        :class="{ 'pt-pin-done': pin.comment.status === 'done', 'pt-pin-active': activeId === pin.comment.id }"
        :style="{ left: `${pin.x}px`, top: `${pin.y}px` }"
        :title="pin.comment.text"
        @click="onPinClick(pin)"
      >
        {{ pin.number }}
      </button>
    </template>

    <form
      v-if="draft"
      class="pt-draft"
      :style="{ left: `${draft.x}px`, top: `${draft.y}px` }"
      @submit.prevent="saveDraft"
    >
      <div class="pt-draft-target">
        <span class="pt-dot" />
        <span class="pt-mono pt-truncate">{{ draft.element.components[0] ? `${draft.element.components[0]} › ${draft.element.tag}` : draft.element.tag }}</span>
        <span
          v-if="draft.element.source"
          class="pt-muted pt-mono pt-truncate"
        >{{ draft.element.source }}</span>
      </div>
      <textarea
        ref="draftInput"
        v-model="draftText"
        rows="4"
        placeholder="What should change here?"
        @keydown.meta.enter.prevent="saveDraft"
        @keydown.ctrl.enter.prevent="saveDraft"
        @keydown.stop
      />
      <p
        v-if="!sessionId"
        class="pt-warning"
      >
        No Claude Code session with the Pintell plugin is running, so there is nowhere to save this yet.
      </p>
      <div class="pt-row">
        <span class="pt-muted pt-small"><span class="pt-key">⌘ ↵</span> to save</span>
        <div class="pt-row pt-gap-8">
          <button
            type="button"
            class="pt-button pt-button-ghost"
            @click="draft = null"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="pt-button pt-button-primary"
            :disabled="!draftText.trim() || !sessionId || saving"
          >
            {{ saving ? 'Saving…' : 'Save' }}
          </button>
        </div>
      </div>
    </form>

    <template v-if="visible">
      <section
        v-if="panelOpen"
        class="pt-panel"
        :style="panelStyle"
      >
        <header class="pt-header">
          <div class="pt-brand">
            <span class="pt-logo">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
              ><path
                d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
              /><circle
                cx="12"
                cy="9"
                r="2.5"
                fill="currentColor"
              /></svg>
            </span>
            <span class="pt-title">Pintell</span>
          </div>
          <div class="pt-row pt-gap-4">
            <button
              type="button"
              class="pt-icon"
              :class="{ 'pt-icon-on': view === 'settings' }"
              title="Settings"
              @click="view = view === 'settings' ? 'list' : 'settings'"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              ><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle
                cx="16"
                cy="7"
                r="2"
              /><circle
                cx="8"
                cy="17"
                r="2"
              /></svg>
            </button>
            <button
              type="button"
              class="pt-icon"
              title="Hide Pintell"
              @click="hide"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              ><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        </header>

        <div class="pt-session">
          <button
            type="button"
            class="pt-session-button"
            :disabled="!sessions.length"
            @click="sessionMenu = !sessionMenu"
          >
            <span
              class="pt-status-dot"
              :class="{ 'pt-status-dot-on': connected && session }"
            />
            <span class="pt-session-text">
              <span class="pt-truncate">{{ !connected ? 'Bridge offline' : session ? sessionName(session) : 'No Claude Code session' }}</span>
              <span class="pt-muted pt-small pt-truncate">{{ !connected ? 'Start Claude Code with the Pintell plugin' : session ? `${folderName(session.cwd)} · ${ago(session.lastActive)}` : 'Start Claude Code with the Pintell plugin' }}</span>
            </span>
            <svg
              v-if="sessions.length"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            ><path d="m7 10 5 5 5-5" /></svg>
          </button>
          <div
            v-if="sessionMenu"
            class="pt-menu"
          >
            <button
              v-for="item in sessions"
              :key="item.id"
              type="button"
              class="pt-menu-item"
              :class="{ 'pt-menu-item-on': item.id === sessionId }"
              @click="selectSession(item.id)"
            >
              <span class="pt-truncate">{{ sessionName(item) }}</span>
              <span class="pt-muted pt-small pt-truncate">{{ folderName(item.cwd) }} · {{ ago(item.lastActive) }} · {{ item.id.slice(0, 8) }}</span>
            </button>
          </div>
        </div>

        <div
          v-if="view === 'settings'"
          class="pt-body"
        >
          <label class="pt-setting">
            <span>
              <span>Delete comments when the session ends</span>
              <span class="pt-muted pt-small">Comments and screenshots are removed when this Claude Code session closes.</span>
            </span>
            <input
              type="checkbox"
              class="pt-switch"
              :checked="settings.deleteOnSessionEnd"
              @change="setSetting('deleteOnSessionEnd', ($event.target as HTMLInputElement).checked)"
            >
          </label>
          <label class="pt-setting">
            <span>
              <span>Start Claude when sending</span>
              <span class="pt-muted pt-small">Claude starts reading as soon as you press Send.</span>
            </span>
            <input
              type="checkbox"
              class="pt-switch"
              :checked="settings.wakeOnSend"
              @change="setSetting('wakeOnSend', ($event.target as HTMLInputElement).checked)"
            >
          </label>
          <label class="pt-setting">
            <span>
              <span>Take screenshots</span>
              <span class="pt-muted pt-small">The element and the whole screen, saved next to each comment.</span>
            </span>
            <input
              type="checkbox"
              class="pt-switch"
              :checked="settings.screenshots"
              @change="setSetting('screenshots', ($event.target as HTMLInputElement).checked)"
            >
          </label>
          <div class="pt-shortcuts">
            <span class="pt-row"><span>Show or hide</span><span class="pt-key">{{ toggleLabel }}</span></span>
            <span class="pt-row"><span>Comment on an element</span><span class="pt-key">{{ altClickLabel }}</span></span>
            <span class="pt-row"><span>Start picking</span><span class="pt-key">C C</span></span>
          </div>
        </div>

        <template v-else>
          <div class="pt-tabs">
            <button
              type="button"
              :class="{ 'pt-tab-on': scope === 'page' }"
              @click="scope = 'page'"
            >
              This page
            </button>
            <button
              type="button"
              :class="{ 'pt-tab-on': scope === 'all' }"
              @click="scope = 'all'"
            >
              All pages <span class="pt-muted">{{ comments.length }}</span>
            </button>
          </div>
          <ol class="pt-body pt-list">
            <li
              v-for="comment in shownComments"
              :key="comment.id"
              :data-comment="comment.id"
              class="pt-card"
              :class="{ 'pt-card-active': activeId === comment.id, 'pt-card-done': comment.status === 'done' }"
            >
              <div class="pt-row pt-gap-8">
                <button
                  type="button"
                  class="pt-number"
                  title="Show on page"
                  @click="locate(comment)"
                >
                  {{ numbered.get(comment.id) }}
                </button>
                <span
                  class="pt-chip"
                  :class="`pt-chip-${comment.status}`"
                >{{ STATUS_LABEL[comment.status] }}</span>
                <span
                  v-if="scope === 'all'"
                  class="pt-muted pt-small pt-truncate"
                >{{ comment.path }}</span>
                <button
                  type="button"
                  class="pt-icon pt-icon-small pt-push"
                  title="Delete"
                  @click="remove(comment)"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  ><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                </button>
              </div>
              <p class="pt-text">
                {{ comment.text }}
              </p>
              <div class="pt-meta">
                <img
                  v-if="shotUrl(comment, 'element')"
                  :src="shotUrl(comment, 'element')!"
                  class="pt-thumb"
                  alt=""
                  title="Open the full screenshot"
                  @click="openShot(comment)"
                >
                <span class="pt-meta-text">
                  <span class="pt-mono pt-truncate">{{ comment.element.components[0] ? `${comment.element.components[0]} › ${comment.element.tag}` : comment.element.tag }}</span>
                  <span
                    v-if="comment.element.source"
                    class="pt-muted pt-mono pt-small pt-truncate"
                  >{{ comment.element.source }}</span>
                </span>
              </div>
              <p
                v-if="comment.reply"
                class="pt-reply"
              >
                <span class="pt-reply-name">Claude</span> {{ comment.reply }}
              </p>
            </li>
            <li
              v-if="!shownComments.length"
              class="pt-empty"
            >
              <span>No comments {{ scope === 'page' ? 'on this page' : '' }} yet.</span>
              <span class="pt-muted pt-small">Press Comment, or use {{ altClickLabel }} on anything.</span>
            </li>
          </ol>
        </template>

        <footer class="pt-footer">
          <button
            type="button"
            class="pt-button pt-button-ghost"
            :class="{ 'pt-button-on': picking }"
            @click="picking ? stopPicking() : startPicking()"
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            ><path d="M12 5v14M5 12h14" /></svg>
            {{ picking ? 'Picking…' : 'Comment' }}
          </button>
          <div class="pt-row pt-gap-8">
            <button
              type="button"
              class="pt-bolt"
              :disabled="!session"
              title="Tell Claude to read the comments now"
              @click="wake"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="currentColor"
              ><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
            </button>
            <button
              type="button"
              class="pt-button pt-button-primary"
              :disabled="!drafts.length || !session"
              @click="sendAll"
            >
              Send {{ drafts.length || '' }} to Claude
            </button>
          </div>
        </footer>
      </section>

      <button
        type="button"
        class="pt-launcher"
        :class="{ 'pt-launcher-dragging': dragging.active && dragging.moved, 'pt-launcher-open': panelOpen }"
        :style="launcherStyle"
        title="Pintell"
        @pointerdown="onLauncherDown"
        @pointermove="onLauncherMove"
        @pointerup="onLauncherUp"
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
        ><path
          d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linejoin="round"
        /><circle
          cx="12"
          cy="9"
          r="2.5"
          fill="currentColor"
        /></svg>
        <span
          v-if="badge"
          class="pt-badge"
        >{{ badge }}</span>
      </button>

      <div
        v-if="toast"
        class="pt-toast"
      >
        {{ toast }}
      </div>
    </template>
  </div>
</template>

<style>
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  pointer-events: none;
  font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Inter, Roboto, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  color: #fff;
  -webkit-font-smoothing: antialiased;
}

* {
  box-sizing: border-box;
}

button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}

button:disabled {
  cursor: default;
  opacity: 0.4;
}

.pt {
  --on-accent: var(--bg);
  --surface: rgba(255, 255, 255, 0.07);
  --surface-hover: rgba(255, 255, 255, 0.12);
  --muted: rgba(255, 255, 255, 0.56);
  --ring: rgba(255, 255, 255, 0.12);
  --glow: color-mix(in srgb, var(--accent) 45%, transparent);
  --soft: color-mix(in srgb, var(--accent) 14%, transparent);
}

.pt-picker {
  position: fixed;
  inset: 0;
  cursor: crosshair;
}

.pt-outline {
  position: fixed;
  border: 2px solid var(--accent);
  border-radius: 4px;
  background: var(--soft);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4), 0 0 24px var(--glow);
  transition: all 60ms ease-out;
}

.pt-outline-label {
  position: absolute;
  left: -2px;
  bottom: calc(100% + 8px);
  display: inline-flex;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--bg);
  color: #fff;
  font: 500 12px/16px ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: nowrap;
  box-shadow: 0 0 0 1px var(--accent), 0 0 16px var(--glow);
}

.pt-outline-label em {
  color: var(--muted);
  font-style: normal;
}

.pt-outline-label-inside {
  bottom: auto;
  top: 8px;
  left: 8px;
}

.pt-hint {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  background: var(--bg);
  font-weight: 500;
  box-shadow: 0 0 0 1px var(--ring), 0 8px 32px rgba(0, 0, 0, 0.4);
}

.pt-key {
  display: inline-flex;
  align-items: center;
  padding: 0 8px;
  border-radius: 4px;
  background: var(--surface-hover);
  font: 500 12px/24px ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: nowrap;
}

.pt-pin {
  position: fixed;
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
  border-radius: 999px;
  background: var(--bg);
  color: var(--accent);
  font-size: 12px;
  font-weight: 700;
  box-shadow: 0 0 0 2px var(--accent), 0 0 16px var(--glow);
  transition: transform 120ms ease-out;
}

.pt-pin:hover,
.pt-pin-active {
  transform: translate(-50%, -50%) scale(1.2);
}

.pt-pin-done {
  color: #fff;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.6);
  opacity: 0.72;
}

.pt-draft,
.pt-panel,
.pt-menu,
.pt-toast {
  pointer-events: auto;
  background: var(--bg);
  box-shadow: 0 0 0 1px var(--ring), 0 24px 64px rgba(0, 0, 0, 0.5);
}

.pt-draft {
  position: fixed;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 320px;
  padding: 16px;
  border-radius: 16px;
  box-shadow: 0 0 0 1px var(--accent), 0 0 32px var(--glow), 0 24px 64px rgba(0, 0, 0, 0.5);
}

.pt-draft-target {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12px;
}

.pt-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

textarea {
  width: 100%;
  resize: none;
  padding: 8px;
  border: 0;
  border-radius: 8px;
  outline: none;
  background: var(--surface);
  color: #fff;
  font: inherit;
}

textarea:focus {
  box-shadow: 0 0 0 1px var(--accent);
}

textarea::placeholder {
  color: var(--muted);
}

.pt-warning {
  margin: 0;
  padding: 8px;
  border-radius: 8px;
  background: rgba(255, 196, 0, 0.12);
  color: #ffd666;
  font-size: 12px;
}

.pt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
}

.pt-gap-4 {
  gap: 4px;
}

.pt-gap-8 {
  gap: 8px;
  justify-content: flex-start;
}

.pt-push {
  margin-left: auto;
}

.pt-muted {
  color: var(--muted);
}

.pt-small {
  font-size: 12px;
}

.pt-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.pt-truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.pt-button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 16px;
  border-radius: 8px;
  font-weight: 600;
  white-space: nowrap;
  transition: background 120ms, box-shadow 120ms;
}

.pt-button-ghost {
  background: var(--surface);
}

.pt-button-ghost:hover:not(:disabled),
.pt-button-on {
  background: var(--surface-hover);
}

.pt-button-primary {
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 0 16px var(--glow);
}

.pt-button-primary:hover:not(:disabled) {
  box-shadow: 0 0 24px var(--accent);
}

.pt-button-primary:disabled {
  box-shadow: none;
}

.pt-panel {
  position: fixed;
  display: flex;
  flex-direction: column;
  width: 360px;
  max-height: min(640px, calc(100vh - 96px));
  border-radius: 16px;
  overflow: hidden;
}

.pt-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 16px 8px;
}

.pt-brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pt-logo {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--on-accent);
  box-shadow: 0 0 16px var(--glow);
}

.pt-title {
  font-weight: 700;
  font-size: 16px;
}

.pt-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  color: var(--muted);
}

.pt-icon:hover,
.pt-icon-on {
  background: var(--surface);
  color: #fff;
}

.pt-icon-small {
  width: 24px;
  height: 24px;
}

.pt-session {
  position: relative;
  padding: 0 16px 8px;
}

.pt-session-button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px;
  border-radius: 12px;
  background: var(--surface);
  text-align: left;
}

.pt-session-button:hover:not(:disabled) {
  background: var(--surface-hover);
}

.pt-session-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.pt-status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin: 0 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.3);
}

.pt-status-dot-on {
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

.pt-menu {
  position: absolute;
  z-index: 1;
  left: 16px;
  right: 16px;
  top: calc(100% - 4px);
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 240px;
  padding: 8px;
  border-radius: 12px;
  overflow-y: auto;
}

.pt-menu-item {
  display: flex;
  flex-direction: column;
  padding: 8px;
  border-radius: 8px;
  text-align: left;
}

.pt-menu-item:hover {
  background: var(--surface);
}

.pt-menu-item-on {
  background: var(--soft);
}

.pt-tabs {
  display: flex;
  gap: 4px;
  margin: 0 16px 8px;
  padding: 4px;
  border-radius: 12px;
  background: var(--surface);
}

.pt-tabs button {
  flex: 1;
  height: 32px;
  border-radius: 8px;
  font-weight: 500;
  color: var(--muted);
}

.pt-tabs .pt-tab-on {
  background: var(--surface-hover);
  color: #fff;
}

.pt-body {
  flex: 1;
  margin: 0;
  padding: 0 16px 8px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}

.pt-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  list-style: none;
}

.pt-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border-radius: 12px;
  background: var(--surface);
  transition: box-shadow 120ms;
}

.pt-card-active {
  box-shadow: 0 0 0 1px var(--accent), 0 0 16px var(--glow);
}

.pt-card-done {
  opacity: 0.6;
}

.pt-number {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 700;
}

.pt-card-done .pt-number {
  background: #fff;
}

.pt-chip {
  padding: 0 8px;
  border-radius: 999px;
  background: var(--surface-hover);
  font-size: 12px;
  line-height: 24px;
  white-space: nowrap;
}

.pt-chip-sent,
.pt-chip-seen {
  background: var(--soft);
  color: var(--accent);
}

.pt-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.pt-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pt-thumb {
  flex: none;
  width: 72px;
  height: 48px;
  object-fit: contain;
  border-radius: 8px;
  background: #fff;
  cursor: zoom-in;
}

.pt-meta-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.pt-reply {
  margin: 0;
  padding: 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  white-space: pre-wrap;
}

.pt-reply-name {
  color: var(--accent);
  font-weight: 600;
}

.pt-empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 24px 16px;
  border-radius: 12px;
  background: var(--surface);
  text-align: center;
}

.pt-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  padding: 16px;
  border-radius: 12px;
  background: var(--surface);
  cursor: pointer;
}

.pt-setting > span {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pt-switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 40px;
  height: 24px;
  margin: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
  transition: background 120ms;
}

.pt-switch::after {
  content: '';
  position: absolute;
  top: 4px;
  left: 4px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #fff;
  transition: transform 120ms;
}

.pt-switch:checked {
  background: var(--accent);
  box-shadow: 0 0 12px var(--glow);
}

.pt-switch:checked::after {
  transform: translateX(16px);
  background: var(--bg);
}

.pt-shortcuts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border-radius: 12px;
  background: var(--surface);
}

.pt-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 16px 16px;
}

.pt-bolt {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  color: var(--accent);
  background: var(--soft);
  transition: box-shadow 120ms;
}

.pt-bolt:hover:not(:disabled) {
  box-shadow: 0 0 0 1px var(--accent), 0 0 16px var(--glow);
}

.pt-launcher {
  position: fixed;
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 999px;
  background: var(--bg);
  color: #fff;
  box-shadow: 0 0 0 1px var(--ring), 0 8px 24px rgba(0, 0, 0, 0.4);
  cursor: grab;
  touch-action: none;
  transition: box-shadow 160ms, color 160ms;
}

.pt-launcher:hover,
.pt-launcher-open {
  color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent), 0 0 24px var(--glow), 0 8px 24px rgba(0, 0, 0, 0.4);
}

.pt-launcher-dragging {
  cursor: grabbing;
  transition: none;
}

.pt-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  text-align: center;
  box-shadow: 0 0 0 2px var(--bg);
}

.pt-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  max-width: 400px;
  padding: 8px 16px;
  border-radius: 12px;
  box-shadow: 0 0 0 1px var(--accent), 0 0 24px var(--glow), 0 24px 64px rgba(0, 0, 0, 0.5);
}
</style>
