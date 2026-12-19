const TOKEN_KEY = 'token'

let setToken = (token) => {
  window.localStorage.setItem(TOKEN_KEY, token)
}

let getToken = () => {
  return window.localStorage.getItem(TOKEN_KEY) || ''
}

let clearToken = () => {
  window.localStorage.removeItem(TOKEN_KEY)
}

/**
 * 统一请求封装。
 * 后端契约：{code, msg, data}，code=0 成功；401 表示未登录/token 失效。
 * - method: 'POST'（默认）或 'GET'（GET 时 data 拼成 query string）
 * - 成功 resolve(data)，失败 reject(Error(msg))，并带上 err.code
 * - 收到 401 自动清 token 并跳回登录页
 */
let request = (url, data = {}, { method = 'POST' } = {}) => {
  return new Promise((resolve, reject) => {
    let fullUrl = import.meta.env.VITE_API_URL + url
    if (method === 'GET' && Object.keys(data).length > 0) {
      fullUrl += '?' + new URLSearchParams(data).toString()
    }
    let xhr = new XMLHttpRequest()
    xhr.open(method, fullUrl, true)
    xhr.setRequestHeader('Content-type', 'application/json')
    let token = getToken()
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token)
    xhr.onreadystatechange = () => {
      if (xhr.readyState !== 4) return
      if (xhr.status !== 200) {
        reject(new Error('网络请求失败（' + xhr.status + '）'))
        return
      }
      let ret
      try {
        ret = JSON.parse(xhr.responseText)
      } catch (e) {
        reject(new Error('响应格式错误'))
        return
      }
      if (ret.code !== 0) {
        if (ret.code === 401) {
          clearToken()
          window.location.hash = '#/'
          reject(new Error(ret.msg || '请先登录'))
          return
        }
        let err = new Error(ret.msg || '请求失败')
        err.code = ret.code
        reject(err)
        return
      }
      resolve(ret.data)
    }
    xhr.send(JSON.stringify(data))
  })
}

let API = {
  user: {
    login(param) {
      return request('/login', param).then((data) => {
        setToken(data.token)
        return data
      })
    },
    logout() {
      return request('/logout', {}).then((data) => {
        clearToken()
        return data
      })
    },
    changePassword(param) {
      return request('/user/change-password', param).then((data) => {
        clearToken() // 后端已吊销全部 token，必须重新登录
        return data
      })
    }
  },
  note: {
    list() {
      return request('/note/get_list')
    },
    create(categoryId) {
      return request('/note/save', { category_id: categoryId, id: 0, title: '新笔记', content: '' })
    },
    update(id, title, content) {
      return request('/note/save', { id, title, content })
    },
    get(id) {
      return request('/note/get', { id })
    },
    del(id) {
      return request('/note/delete', { id })
    },
    search(param) {
      return request('/note/search', param, { method: 'GET' })
    }
  },
  category: {
    list() {
      return request('/category/list')
    },
    create(parent, name) {
      return request('/category/create', { parent, name })
    },
    rename(id, name) {
      return request('/category/rename', { id, name })
    },
    move(id, parent) {
      return request('/category/move', { id, parent })
    }
  }
}

export default API
export { clearToken, getToken }
