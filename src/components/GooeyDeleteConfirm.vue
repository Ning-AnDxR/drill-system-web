<template>
  <span class="gooey-delete-entry" :class="{ 'is-trigger-hidden': hideTrigger }">
    <button
      v-if="!hideTrigger"
      type="button"
      class="gooey-delete-trigger"
      :class="{ 'has-label': triggerLabel }"
      :title="triggerTitle"
      :aria-label="triggerTitle"
      :disabled="disabled"
      @click.stop="openConfirm"
    >
      <el-icon><Delete /></el-icon>
      <span v-if="triggerLabel">{{ triggerLabel }}</span>
    </button>

    <Teleport to="body">
      <Transition name="gooey-overlay">
        <div
          v-if="open"
          class="gooey-confirm-overlay"
          @mousedown.self="closeOnBackdrop"
          @keydown.esc.stop.prevent="requestClose"
        >
          <section
            class="gooey-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            :aria-label="heading"
            :class="{ 'is-busy': loading }"
          >
            <button
              type="button"
              class="gooey-dialog-close"
              aria-label="关闭"
              :disabled="loading"
              @click="requestClose"
            >
              <el-icon><Close /></el-icon>
            </button>

            <header class="gooey-confirm-head">
              <span class="gooey-warning-icon"><el-icon><WarningFilled /></el-icon></span>
              <div>
                <h3>{{ heading }}</h3>
                <p>{{ message }}</p>
              </div>
            </header>

            <div class="gooey-action-shell">
              <div class="gooey-liquid" aria-hidden="true">
                <i class="gooey-blob gooey-blob-cancel"></i>
                <i class="gooey-blob gooey-blob-danger"></i>
              </div>
              <div class="gooey-actions">
                <button
                  ref="cancelButton"
                  type="button"
                  class="gooey-action gooey-cancel"
                  :disabled="loading"
                  @click="requestClose"
                >
                  {{ cancelText }}
                </button>
                <button
                  type="button"
                  class="gooey-action gooey-danger"
                  :disabled="loading"
                  @click="requestConfirm"
                >
                  <el-icon v-if="loading" class="gooey-spinner"><Loading /></el-icon>
                  {{ loading ? '删除中…' : confirmText }}
                </button>
              </div>
            </div>

            <p class="gooey-irreversible">{{ footerText }}</p>
          </section>
        </div>
      </Transition>
    </Teleport>
  </span>
</template>

<script setup>
import { Close, Delete, Loading, WarningFilled } from '@element-plus/icons-vue'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  hideTrigger: { type: Boolean, default: false },
  triggerTitle: { type: String, default: '删除' },
  triggerLabel: { type: String, default: '' },
  heading: { type: String, default: '确认删除预案' },
  message: { type: String, default: '请确认是否删除这条预案。' },
  confirmText: { type: String, default: '确认删除' },
  cancelText: { type: String, default: '取消' },
  footerText: { type: String, default: '删除后无法恢复，相关审批留痕也会一并移除。' }
})

const emit = defineEmits(['update:open', 'confirm'])
const cancelButton = ref(null)
let previousFocus = null

watch(() => props.open, async open => {
  if (open) {
    previousFocus = document.activeElement
    document.body.style.overflow = 'hidden'
    await nextTick()
    cancelButton.value?.focus()
    return
  }
  document.body.style.overflow = ''
  if (previousFocus && typeof previousFocus.focus === 'function') {
    await nextTick()
    previousFocus.focus()
  }
})

onBeforeUnmount(() => {
  document.body.style.overflow = ''
})

function openConfirm() {
  if (!props.disabled) emit('update:open', true)
}

function requestClose() {
  if (!props.loading) emit('update:open', false)
}

function closeOnBackdrop() {
  if (!props.loading) emit('update:open', false)
}

function requestConfirm() {
  if (!props.loading) emit('confirm')
}
</script>

<style scoped>
.gooey-delete-entry {
  display: inline-flex;
  flex: none;
}

.gooey-delete-entry.is-trigger-hidden {
  display: none;
}

.gooey-delete-trigger {
  width: 30px;
  height: 30px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 1px solid rgba(143, 168, 201, .28);
  border-radius: 50%;
  background: rgba(7, 18, 37, .46);
  color: #8fa8c9;
  cursor: pointer;
  transition: color .18s, border-color .18s, background .18s, box-shadow .18s, transform .18s;
}

.gooey-delete-trigger.has-label {
  width: auto;
  min-width: 30px;
  padding: 0 11px;
  grid-template-columns: auto auto;
  gap: 6px;
  border-radius: 6px;
  color: #ffadb9;
  font: inherit;
  font-size: 11.5px;
  letter-spacing: .4px;
}

.gooey-delete-trigger:hover,
.gooey-delete-trigger:focus-visible {
  border-color: rgba(255, 77, 94, .46);
  background: rgba(255, 77, 94, .07);
  color: #ffc5ce;
  box-shadow: 0 0 0 2px rgba(255, 77, 94, .06);
  outline: none;
}

.gooey-delete-trigger:active {
  transform: scale(.94);
}

.gooey-delete-trigger:disabled {
  opacity: .38;
  cursor: not-allowed;
}

.gooey-confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 3200;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(2, 8, 18, .72);
  backdrop-filter: blur(4px);
}

.gooey-confirm-dialog {
  position: relative;
  width: min(440px, calc(100vw - 32px));
  padding: 22px 24px 16px;
  overflow: hidden;
  border: 1px solid rgba(0, 212, 255, .24);
  border-radius: 10px;
  background:
    linear-gradient(150deg, rgba(17, 43, 76, .96), rgba(5, 17, 35, .98)),
    #071426;
  box-shadow:
    0 22px 60px rgba(0, 0, 0, .52),
    0 0 32px rgba(0, 212, 255, .12),
    inset 0 1px 0 rgba(255, 255, 255, .04);
  animation: gooey-dialog-in .26s cubic-bezier(.2, .8, .2, 1) both;
}

.gooey-confirm-dialog::before,
.gooey-confirm-dialog::after {
  content: "";
  position: absolute;
  width: 46px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(0, 212, 255, .58));
  pointer-events: none;
}

.gooey-confirm-dialog::before {
  top: 8px;
  left: 8px;
}

.gooey-confirm-dialog::after {
  right: 8px;
  bottom: 8px;
  transform: rotate(180deg);
}

.gooey-dialog-close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #6f8aa5;
  cursor: pointer;
}

.gooey-dialog-close:hover,
.gooey-dialog-close:focus-visible {
  color: #dcecff;
  background: rgba(255, 255, 255, .06);
  outline: none;
}

.gooey-confirm-head {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  gap: 12px;
  padding-right: 22px;
}

.gooey-warning-icon {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 77, 94, .34);
  border-radius: 50%;
  background: rgba(255, 77, 94, .08);
  color: #ff8ba0;
  box-shadow: none;
}

.gooey-confirm-head h3 {
  margin: 1px 0 6px;
  color: #eaf6ff;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: .5px;
}

.gooey-confirm-head p {
  margin: 0;
  color: #8fa8c9;
  font-size: 12px;
  line-height: 1.75;
  overflow-wrap: anywhere;
}

.gooey-action-shell {
  position: relative;
  height: 64px;
  margin: 20px 10px 7px;
}

.gooey-liquid {
  position: absolute;
  inset: 8px 0;
  opacity: .5;
  filter: blur(5px) contrast(12);
  pointer-events: none;
}

.gooey-blob {
  position: absolute;
  top: 0;
  bottom: 0;
  width: calc(50% - 7px);
  border-radius: 999px;
  transform-origin: center;
}

.gooey-blob-cancel {
  left: 0;
  background: #3f536c;
  animation: gooey-blob-left .68s cubic-bezier(.18, .84, .2, 1) both;
}

.gooey-blob-danger {
  right: 0;
  background: #672936;
  animation: gooey-blob-right .68s cubic-bezier(.18, .84, .2, 1) both;
}

.gooey-actions {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  height: 48px;
  margin-top: 8px;
}

.gooey-action {
  height: 48px;
  border-radius: 999px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: .8px;
  cursor: pointer;
  transition: transform .16s, background .16s, border-color .16s, box-shadow .16s;
}

.gooey-cancel {
  border: 1px solid rgba(143, 168, 201, .32);
  background: rgba(8, 22, 43, .72);
  color: #c4d5e5;
}

.gooey-cancel:hover,
.gooey-cancel:focus-visible {
  border-color: rgba(143, 168, 201, .58);
  background: rgba(25, 46, 70, .86);
  color: #edf6ff;
  outline: none;
}

.gooey-danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid rgba(255, 77, 94, .3);
  background: rgba(54, 13, 23, .76);
  color: #ffd9e0;
  box-shadow: none;
}

.gooey-danger:hover,
.gooey-danger:focus-visible {
  border-color: rgba(255, 109, 126, .5);
  background: rgba(92, 22, 37, .84);
  box-shadow: 0 0 0 2px rgba(255, 77, 94, .06);
  outline: none;
}

.gooey-action:active {
  transform: scale(.985);
}

.gooey-action:disabled {
  cursor: wait;
  opacity: .72;
}

.gooey-spinner {
  animation: gooey-spin .8s linear infinite;
}

.gooey-irreversible {
  margin: 4px 0 0;
  color: #6f879f;
  font-size: 10.5px;
  text-align: center;
}

.gooey-overlay-enter-active,
.gooey-overlay-leave-active {
  transition: opacity .18s ease;
}

.gooey-overlay-enter-from,
.gooey-overlay-leave-to {
  opacity: 0;
}

@keyframes gooey-dialog-in {
  from { opacity: 0; transform: translateY(8px) scale(.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes gooey-blob-left {
  0% { transform: translateX(145px) scale(.22); opacity: 0; }
  28% { opacity: .95; }
  72% { transform: translateX(-5px) scaleX(1.04) scaleY(.96); }
  100% { transform: translateX(0) scale(1); }
}

@keyframes gooey-blob-right {
  0% { transform: translateX(-145px) scale(.22); opacity: 0; }
  28% { opacity: .95; }
  72% { transform: translateX(5px) scaleX(1.04) scaleY(.96); }
  100% { transform: translateX(0) scale(1); }
}

@keyframes gooey-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 520px) {
  .gooey-confirm-dialog {
    padding: 20px 18px 14px;
  }

  .gooey-action-shell {
    margin-inline: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gooey-confirm-dialog,
  .gooey-blob-cancel,
  .gooey-blob-danger,
  .gooey-spinner {
    animation: none;
  }

  .gooey-overlay-enter-active,
  .gooey-overlay-leave-active,
  .gooey-delete-trigger,
  .gooey-action {
    transition: none;
  }
}
</style>
