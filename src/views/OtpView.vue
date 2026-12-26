<template>
  <div class="p-otp" :class="{ ready: ready }">
    <!-- 非阻塞式通知 -->
    <div v-if="notification.show" class="notification" :class="`is-${notification.type}`">
      {{ notification.message }}
      <button class="close" @click="notification.show = false">&times;</button>
    </div>

    <div class="page">
      <div class="header">
        <h2>验证器</h2>
        <div class="header-actions">
          <button class="primary" @click="openCreate">添加</button>
          <button @click="goNotes">返回笔记</button>
        </div>
      </div>

      <div class="otp-list">
        <div v-for="item in entries" :key="item.id" class="otp-card">
          <div class="card-main" title="点击复制验证码" @click="copyText(item.code)">
            <div class="meta">
              <span class="issuer">{{ item.issuer }}</span>
              <span class="account">{{ item.account }}</span>
            </div>
            <div class="code">{{ formattedCode(item.code) }}</div>
            <div class="progress">
              <div
                class="bar"
                :class="{ urgent: item.expires_in <= 5 }"
                :style="{ width: progressPercent(item) + '%' }"
              ></div>
            </div>
            <div class="countdown">{{ item.expires_in }}s</div>
          </div>
          <div class="card-actions">
            <button @click="openEdit(item)">编辑</button>
            <button @click="openSecret(item)">密钥</button>
            <button class="danger" @click="handleDelete(item)">删除</button>
          </div>
        </div>
        <div v-if="ready && entries.length === 0" class="empty">
          还没有条目，点右上角「添加」把各服务的 2FA 密钥集中管理起来
        </div>
      </div>
    </div>

    <!-- 添加对话框 -->
    <div v-if="showCreate" class="modal-mask" @click.self="showCreate = false">
      <div class="modal">
        <h3>添加验证器</h3>
        <div class="form-item">
          <label>供应商</label>
          <input v-model="createForm.issuer" maxlength="120" placeholder="如 GitHub" />
        </div>
        <div class="form-item">
          <label>账号</label>
          <input v-model="createForm.account" maxlength="120" placeholder="邮箱或用户名" />
        </div>
        <div class="form-item">
          <label>密钥（支持直接粘贴 otpauth:// 链接，自动解析）</label>
          <textarea v-model="createForm.secret" rows="3" @input="onSecretInput" placeholder="Base32 密钥或 otpauth:// 链接"></textarea>
        </div>
        <div class="advanced-toggle" @click="advancedOpen = !advancedOpen">
          高级参数（位数 / 步长 / 算法）{{ advancedOpen ? '▲' : '▼' }}
        </div>
        <div v-show="advancedOpen" class="advanced">
          <div class="form-item inline">
            <label>位数</label>
            <select v-model.number="createForm.digits">
              <option :value="6">6 位</option>
              <option :value="8">8 位</option>
            </select>
          </div>
          <div class="form-item inline">
            <label>步长（秒）</label>
            <input v-model.number="createForm.period" type="number" min="15" max="120" />
          </div>
          <div class="form-item inline">
            <label>算法</label>
            <select v-model="createForm.algorithm">
              <option>SHA1</option>
              <option>SHA256</option>
              <option>SHA512</option>
            </select>
          </div>
        </div>
        <div v-if="previewResult" class="preview">
          当前验证码：<b>{{ formattedCode(previewResult.code) }}</b>
          <span class="preview-tip">与手机验证器对上后再保存</span>
        </div>
        <div class="modal-actions">
          <button @click="tryPreview" :disabled="previewLoading || !createForm.secret">试算</button>
          <button class="primary" :disabled="creating" @click="saveCreate">保存</button>
          <button @click="showCreate = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 编辑对话框（只改展示信息，换密钥请删除重建） -->
    <div v-if="showEdit" class="modal-mask" @click.self="showEdit = false">
      <div class="modal">
        <h3>编辑条目</h3>
        <div class="form-item">
          <label>供应商</label>
          <input v-model="editForm.issuer" maxlength="120" />
        </div>
        <div class="form-item">
          <label>账号</label>
          <input v-model="editForm.account" maxlength="120" />
        </div>
        <div class="modal-actions">
          <button class="primary" :disabled="editing" @click="saveEdit">保存</button>
          <button @click="showEdit = false">取消</button>
        </div>
      </div>
    </div>

    <!-- 查看密钥对话框（换手机 / 备份用） -->
    <div v-if="showSecret" class="modal-mask" @click.self="showSecret = false">
      <div class="modal">
        <h3>查看密钥</h3>
        <div class="secret-view">
          <div class="secret-label">{{ secretView.issuer }} · {{ secretView.account }}</div>
          <div class="secret-row">
            <code>{{ secretView.secret }}</code>
            <button @click="copyText(secretView.secret)">复制</button>
          </div>
          <div class="secret-row">
            <code class="uri">{{ secretView.otpauthUri }}</code>
            <button @click="copyText(secretView.otpauthUri)">复制</button>
          </div>
          <div class="secret-tip">密钥等同于密码，请勿泄露。扫码或复制到新设备即可迁移。</div>
        </div>
        <div class="modal-actions">
          <button class="primary" @click="showSecret = false">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import API from '../lib/api.js'
import { verify } from '../lib/verify.js'
import { isOtpauthUri, parseOtpInput } from '../lib/otpUri.js'

// =========== 响应式状态定义 (Reactive State) ===========

const router = useRouter()
const ready = ref(false)
const entries = ref([])

// 通知状态
const notification = reactive({
  show: false,
  message: '',
  type: 'error' // 'info', 'success', 'error'
})

// 添加对话框
const showCreate = ref(false)
const creating = ref(false)
const previewLoading = ref(false)
const previewResult = ref(null)
const advancedOpen = ref(false)
const createForm = reactive({
  issuer: '',
  account: '',
  secret: '',
  digits: 6,
  period: 30,
  algorithm: 'SHA1'
})

// 编辑对话框
const showEdit = ref(false)
const editing = ref(false)
const editForm = reactive({ id: 0, issuer: '', account: '' })

// 查看密钥对话框
const showSecret = ref(false)
const secretView = reactive({ issuer: '', account: '', secret: '', otpauthUri: '' })

let timerId = null
let reloading = false

// =========== 计算属性 (Computed) ===========

function formattedCode(code) {
  let text = String(code || '')
  if (text.length === 6) return text.replace(/^(\d{3})(\d{3})$/, '$1 $2')
  if (text.length === 8) return text.replace(/^(\d{4})(\d{4})$/, '$1 $2')
  return text
}

function progressPercent(item) {
  if (!item.period) return 0
  return Math.max(0, Math.min(100, (item.expires_in / item.period) * 100))
}

// =========== 方法 (Methods) ===========

function showNotification(message, type = 'error', duration = 3000) {
  notification.message = message
  notification.type = type
  notification.show = true
  setTimeout(() => {
    notification.show = false
  }, duration)
}

function goNotes() {
  router.push({ name: 'notes' })
}

async function loadList() {
  if (reloading) return
  reloading = true
  try {
    let data = await API.otp.list()
    entries.value = data.list || []
  } catch (err) {
    showNotification(err.message || '验证器加载失败')
  }
  reloading = false
}

// 每秒本地倒计时；有验证码过期就整表重拉（服务端算码，secret 不下发）
function onTick() {
  let expired = false
  entries.value.forEach((item) => {
    item.expires_in -= 1
    if (item.expires_in <= 0) expired = true
  })
  if (expired) loadList()
}

async function copyText(text) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    showNotification('已复制', 'success')
  } catch (err) {
    let textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    showNotification('已复制', 'success')
  }
}

// --- 添加 ---

function openCreate() {
  createForm.issuer = ''
  createForm.account = ''
  createForm.secret = ''
  createForm.digits = 6
  createForm.period = 30
  createForm.algorithm = 'SHA1'
  previewResult.value = null
  advancedOpen.value = false
  showCreate.value = true
}

// 密钥框输入：检测到 otpauth 链接就自动解析填充
function onSecretInput() {
  let raw = createForm.secret.trim()
  if (!isOtpauthUri(raw)) return
  let parsed = parseOtpInput(raw)
  if (!parsed) {
    showNotification('otpauth 链接解析失败，请检查链接')
    return
  }
  createForm.issuer = parsed.issuer || createForm.issuer
  createForm.account = parsed.account || createForm.account
  createForm.secret = parsed.secret
  createForm.digits = parsed.digits
  createForm.period = parsed.period
  createForm.algorithm = parsed.algorithm
  if (parsed.digits !== 6 || parsed.period !== 30 || parsed.algorithm !== 'SHA1') {
    advancedOpen.value = true
  }
  previewResult.value = null
  showNotification('已从 otpauth 链接解析', 'success')
}

async function tryPreview() {
  let parsed = parseOtpInput(createForm.secret)
  if (!parsed) {
    showNotification('密钥格式不正确（需 Base32 或 otpauth 链接）')
    return
  }
  createForm.secret = parsed.secret
  previewLoading.value = true
  try {
    previewResult.value = await API.otp.preview({
      secret: parsed.secret,
      digits: createForm.digits,
      period: createForm.period,
      algorithm: createForm.algorithm
    })
  } catch (err) {
    showNotification(err.message || '试算失败')
  }
  previewLoading.value = false
}

async function saveCreate() {
  let issuerVerify = await verify(createForm.issuer, [
    { required: true, message: '请填写供应商' },
    { maxLen: 120, message: '供应商不能超过 120 个字符' }
  ])
  if (issuerVerify) {
    showNotification(issuerVerify.message)
    return
  }
  let accountVerify = await verify(createForm.account, [
    { required: true, message: '请填写账号' },
    { maxLen: 120, message: '账号不能超过 120 个字符' }
  ])
  if (accountVerify) {
    showNotification(accountVerify.message)
    return
  }

  creating.value = true
  try {
    await API.otp.create({
      issuer: createForm.issuer,
      account: createForm.account,
      secret: createForm.secret,
      digits: createForm.digits,
      period: createForm.period,
      algorithm: createForm.algorithm
    })
    showNotification('添加成功', 'success')
    showCreate.value = false
    loadList()
  } catch (err) {
    showNotification(err.message || '添加失败')
  }
  creating.value = false
}

// --- 编辑 ---

function openEdit(item) {
  editForm.id = item.id
  editForm.issuer = item.issuer
  editForm.account = item.account
  showEdit.value = true
}

async function saveEdit() {
  editing.value = true
  try {
    await API.otp.update(editForm.id, editForm.issuer, editForm.account)
    showNotification('已保存', 'success')
    showEdit.value = false
    loadList()
  } catch (err) {
    showNotification(err.message || '保存失败')
  }
  editing.value = false
}

// --- 删除 ---

async function handleDelete(item) {
  if (!window.confirm(`确定删除「${item.issuer} · ${item.account}」吗？删除后需重新绑定才能恢复。`)) return
  try {
    await API.otp.del(item.id)
    showNotification('已删除', 'success')
    loadList()
  } catch (err) {
    showNotification(err.message || '删除失败')
  }
}

// --- 查看密钥 ---

async function openSecret(item) {
  showSecret.value = true
  secretView.issuer = item.issuer
  secretView.account = item.account
  secretView.secret = '加载中...'
  secretView.otpauthUri = ''
  try {
    let data = await API.otp.secret(item.id)
    secretView.secret = data.secret
    secretView.otpauthUri = data.otpauth_uri
  } catch (err) {
    showNotification(err.message || '密钥加载失败')
    showSecret.value = false
  }
}

// =========== 生命周期钩子 (Lifecycle Hooks) ===========

onMounted(async () => {
  await loadList()
  ready.value = true
  timerId = setInterval(onTick, 1000)
})

onUnmounted(() => {
  if (timerId) clearInterval(timerId)
})
</script>

<style lang="less" scoped>
.p-otp {
  display: none;
  min-height: 100vh;
  background-color: #f5f5f5;

  &.ready {
    display: block;
  }

  .page {
    max-width: 680px;
    margin: 0 auto;
    padding: 32px 16px 60px;
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;

    h2 {
      margin: 0;
      font-size: 22px;
      color: #333;
    }

    .header-actions {
      display: flex;
      gap: 8px;

      button {
        padding: 8px 18px;
        border: 1px solid #d0d3d9;
        border-radius: 6px;
        background: white;
        color: #333;
        font-size: 13px;
        cursor: pointer;

        &:hover {
          border-color: #999;
        }

        &.primary {
          background: var(--color-primary, #037aff);
          border-color: var(--color-primary, #037aff);
          color: white;

          &:hover {
            opacity: 0.9;
          }
        }
      }
    }
  }

  .otp-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .otp-card {
    display: flex;
    align-items: center;
    background: white;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 14px 16px;

    .card-main {
      flex: 1;
      cursor: pointer;
      min-width: 0;

      .meta {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin-bottom: 4px;
        overflow: hidden;

        .issuer {
          font-size: 14px;
          font-weight: 600;
          color: #333;
          white-space: nowrap;
        }

        .account {
          font-size: 12px;
          color: #9ca3af;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }

      .code {
        font-family: 'SF Mono', Menlo, Consolas, monospace;
        font-size: 26px;
        letter-spacing: 2px;
        color: var(--color-primary, #037aff);
        font-weight: 600;
        line-height: 1.2;
      }

      .progress {
        margin-top: 8px;
        height: 3px;
        background: #e5e7eb;
        border-radius: 2px;
        overflow: hidden;

        .bar {
          height: 100%;
          background: var(--color-primary, #037aff);
          border-radius: 2px;
          transition: width 1s linear;

          &.urgent {
            background: #ef4444;
          }
        }
      }

      .countdown {
        margin-top: 2px;
        font-size: 11px;
        color: #9ca3af;
      }
    }

    .card-actions {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-left: 12px;

      button {
        background: none;
        border: 1px solid #d0d3d9;
        color: #6b7280;
        border-radius: 6px;
        padding: 4px 12px;
        font-size: 12px;
        cursor: pointer;

        &:hover {
          border-color: #999;
          color: #333;
        }

        &.danger:hover {
          border-color: #ef4444;
          color: #ef4444;
        }
      }
    }
  }

  .empty {
    text-align: center;
    color: #9ca3af;
    font-size: 13px;
    padding: 60px 0;
  }

  .modal-mask {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.4);
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .modal {
    background: white;
    border-radius: 8px;
    padding: 24px;
    width: 420px;
    max-width: calc(100vw - 32px);
    max-height: 85vh;
    overflow-y: auto;

    h3 {
      margin: 0 0 16px;
      font-size: 17px;
      color: #333;
    }

    .form-item {
      margin-bottom: 14px;

      label {
        display: block;
        font-size: 12px;
        color: #6b7280;
        margin-bottom: 4px;
      }

      input,
      textarea,
      select {
        width: 100%;
        padding: 10px;
        border: 1px solid #ddd;
        border-radius: 4px;
        font-size: 14px;
        box-sizing: border-box;

        &:focus {
          outline: none;
          border-color: var(--color-primary, #037aff);
        }
      }

      textarea {
        font-family: 'SF Mono', Menlo, Consolas, monospace;
        resize: vertical;
      }

      &.inline {
        display: flex;
        align-items: center;
        gap: 8px;

        label {
          margin-bottom: 0;
          flex-shrink: 0;
        }
      }
    }

    .advanced-toggle {
      font-size: 12px;
      color: var(--color-primary, #037aff);
      cursor: pointer;
      margin-bottom: 10px;
      user-select: none;
    }

    .advanced {
      border-top: 1px dashed #e5e7eb;
      padding-top: 10px;
    }

    .preview {
      background: #f0f7ff;
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 14px;
      margin-bottom: 14px;

      b {
        font-family: 'SF Mono', Menlo, Consolas, monospace;
        font-size: 18px;
        letter-spacing: 2px;
        color: var(--color-primary, #037aff);
      }

      .preview-tip {
        margin-left: 8px;
        font-size: 12px;
        color: #9ca3af;
      }
    }

    .modal-actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      margin-top: 18px;

      button {
        padding: 9px 18px;
        border: 1px solid #d0d3d9;
        border-radius: 6px;
        background: white;
        color: #333;
        font-size: 13px;
        cursor: pointer;

        &:hover {
          border-color: #999;
        }

        &.primary {
          background: var(--color-primary, #037aff);
          border-color: var(--color-primary, #037aff);
          color: white;

          &:hover {
            opacity: 0.9;
          }
        }

        &:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
      }
    }

    .secret-view {
      .secret-label {
        font-size: 13px;
        color: #6b7280;
        margin-bottom: 10px;
      }

      .secret-row {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 10px;

        code {
          flex: 1;
          background: #f5f5f5;
          border-radius: 4px;
          padding: 8px 10px;
          font-size: 12px;
          word-break: break-all;

          &.uri {
            color: #6b7280;
          }
        }

        button {
          flex-shrink: 0;
          background: none;
          border: 1px solid #d0d3d9;
          border-radius: 4px;
          padding: 6px 10px;
          font-size: 12px;
          cursor: pointer;

          &:hover {
            border-color: #999;
          }
        }
      }

      .secret-tip {
        font-size: 12px;
        color: #d97706;
        margin-top: 6px;
      }
    }
  }

  .notification {
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 200;
    padding: 10px 40px 10px 16px;
    border-radius: 6px;
    font-size: 13px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);

    &.is-error {
      background: #fef2f2;
      color: #dc2626;
      border: 1px solid #fecaca;
    }

    &.is-success {
      background: #f0fdf4;
      color: #16a34a;
      border: 1px solid #bbf7d0;
    }

    &.is-info {
      background: #eff6ff;
      color: #2563eb;
      border: 1px solid #bfdbfe;
    }

    .close {
      position: absolute;
      right: 8px;
      top: 50%;
      transform: translateY(-50%);
      background: none;
      border: none;
      font-size: 16px;
      cursor: pointer;
      color: inherit;
    }
  }
}
</style>
