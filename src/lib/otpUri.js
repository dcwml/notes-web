/**
 * otpauth:// 链接解析与 Base32 密钥归一化（验证器录入用）。
 *
 * 标准 URI 形如：
 *   otpauth://totp/GitHub:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&digits=6&period=30&algorithm=SHA1
 */

let normalizeBase32 = (input) => {
  return String(input || '')
    .replace(/[\s=]/g, '')
    .toUpperCase()
}

/**
 * 判断输入是否是 otpauth:// 链接
 */
let isOtpauthUri = (input) => {
  return /^otpauth:\/\/(totp|hotp)\//i.test(String(input || '').trim())
}

/**
 * 解析 otpauth:// 链接。
 * 成功返回 {issuer, account, secret, digits, period, algorithm}；失败返回 null。
 * label 支持「Issuer:account」「account」两种形式；issuer 优先取 query 参数。
 */
let parseOtpauthUri = (input) => {
  let raw = String(input || '').trim()
  let match = raw.match(/^otpauth:\/\/(totp|hotp)\/([^?]*)\?(.*)$/i)
  if (!match) return null

  let params = new URLSearchParams(match[3])
  let secret = normalizeBase32(params.get('secret'))
  if (!/^[A-Z2-7]+$/.test(secret)) return null

  // label 解码后可能是「Issuer:account」，注意账号本身也可能带冒号（极少见），取第一个冒号分段
  let label = decodeURIComponent(match[2])
  let labelIssuer = ''
  let labelAccount = label
  let colonIndex = label.indexOf(':')
  if (colonIndex > 0) {
    labelIssuer = label.slice(0, colonIndex)
    labelAccount = label.slice(colonIndex + 1)
  }

  let algorithm = (params.get('algorithm') || 'SHA1').toUpperCase()
  if (['SHA1', 'SHA256', 'SHA512'].indexOf(algorithm) === -1) algorithm = 'SHA1'

  let digits = parseInt(params.get('digits'), 10)
  if (digits !== 6 && digits !== 8) digits = 6

  let period = parseInt(params.get('period'), 10)
  if (!(period >= 15 && period <= 120)) period = 30

  return {
    issuer: params.get('issuer') || labelIssuer,
    account: labelAccount,
    secret,
    digits,
    period,
    algorithm
  }
}

/**
 * 录入框通用入口：是 otpauth 链接就解析，否则按 Base32 归一化。
 * 返回 {issuer, account, secret, digits, period, algorithm}（issuer/account 可能为空字符串），解析失败返回 null。
 */
let parseOtpInput = (input) => {
  let raw = String(input || '').trim()
  if (isOtpauthUri(raw)) {
    return parseOtpauthUri(raw)
  }
  let secret = normalizeBase32(raw)
  if (!/^[A-Z2-7]+$/.test(secret)) return null
  return { issuer: '', account: '', secret, digits: 6, period: 30, algorithm: 'SHA1' }
}

export { parseOtpauthUri, parseOtpInput, isOtpauthUri, normalizeBase32 }
