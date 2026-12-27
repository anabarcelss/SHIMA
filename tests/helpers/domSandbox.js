"use strict"

const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const vm = require('node:vm')

const ROOT_DIR = path.resolve(__dirname, '../..')
const localHttpAgent = new http.Agent({ keepAlive: true, noDelay: true })

async function fastLocalHttpFetch(urlStr, fetchInit = {}, fallbackFetch = globalThis.fetch) {
    let bodyBuffer = null
    if (fetchInit.body !== undefined && fetchInit.body !== null) {
        if (typeof fetchInit.body === 'string') {
            bodyBuffer = Buffer.from(fetchInit.body, 'utf8')
        } else if (Buffer.isBuffer(fetchInit.body)) {
            bodyBuffer = fetchInit.body
        } else if (fetchInit.body instanceof Uint8Array) {
            bodyBuffer = Buffer.from(fetchInit.body.buffer, fetchInit.body.byteOffset, fetchInit.body.byteLength)
        } else if (fetchInit.body instanceof ArrayBuffer) {
            bodyBuffer = Buffer.from(fetchInit.body)
        } else if (typeof fetchInit.body.arrayBuffer === 'function') {
            bodyBuffer = Buffer.from(await fetchInit.body.arrayBuffer())
        } else {
            return fallbackFetch(urlStr, fetchInit)
        }
    }

    const headers = { ...(fetchInit.headers || {}) }
    if (bodyBuffer !== null) {
        const hasContentLength = Object.keys(headers).some((k) => k.toLowerCase() === 'content-length')
        if (!hasContentLength) {
            headers['Content-Length'] = String(bodyBuffer.byteLength)
        }
    }

    const parsedUrl = new URL(urlStr)
    const enviarRequisicao = (ehTentativaExtra) =>
        new Promise((resolve, reject) => {
            let respostaRecebida = false
            const req = http.request(
                parsedUrl,
                {
                    method: fetchInit.method || 'GET',
                    headers,
                    agent: ehTentativaExtra ? false : localHttpAgent,
                },
                (res) => {
                    respostaRecebida = true
                    const chunks = []
                    res.on('data', (chunk) => chunks.push(chunk))
                    res.on('end', () => {
                        const respHeaders = new Headers()
                        const rawHeaders = Array.isArray(res.rawHeaders) ? res.rawHeaders : []
                        for (let i = 0; i < rawHeaders.length; i += 2) {
                            const key = rawHeaders[i]
                            const val = rawHeaders[i + 1]
                            if (!key) continue
                            const lower = key.toLowerCase()
                            if (lower === 'transfer-encoding' || lower === 'connection') continue
                            respHeaders.append(key, val)
                        }
                        const status = res.statusCode || 200
                        const nullBodyStatus = status === 101 || status === 204 || status === 205 || status === 304
                        resolve(
                            new Response(nullBodyStatus ? null : Buffer.concat(chunks), {
                                status,
                                statusText: res.statusMessage || '',
                                headers: respHeaders,
                            })
                        )
                    })
                    res.on('error', (err) => reject(new TypeError('fetch failed', { cause: err })))
                }
            )
            req.setNoDelay(true)
            req.on('error', (err) => {
                const erroSocketObsoleto =
                    err && (err.code === 'ECONNRESET' || err.code === 'EPIPE' || err.code === 'ECONNABORTED')
                if (!ehTentativaExtra && !respostaRecebida && req.reusedSocket && erroSocketObsoleto) {
                    enviarRequisicao(true).then(resolve, reject)
                    return
                }
                reject(new TypeError('fetch failed', { cause: err }))
            })
            if (bodyBuffer !== null) {
                req.end(bodyBuffer)
            } else {
                req.end()
            }
        })

    return enviarRequisicao(false)
}

function decodeEntities(text) {
    return String(text || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
}

function parseAttributes(attrString) {
    const attrs = {}
    const regex = /([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
    let match
    while ((match = regex.exec(attrString)) !== null) {
        const name = match[1].toLowerCase()
        const rawVal = match[2] ?? match[3] ?? match[4]
        attrs[name] = rawVal === undefined ? '' : decodeEntities(rawVal)
    }
    return attrs
}

class MockClassList {
    constructor(el) {
        this.el = el
        this.set = new Set(String(el._attrs.class || '').split(/\s+/).filter(Boolean))
    }

    _sync() {
        this.el._attrs.class = Array.from(this.set).join(' ')
    }

    add(...names) {
        for (const name of names) {
            if (name) this.set.add(name)
        }
        this._sync()
    }

    remove(...names) {
        for (const name of names) {
            this.set.delete(name)
        }
        this._sync()
    }

    toggle(name, force) {
        if (force === true) {
            this.set.add(name)
            this._sync()
            return true
        }
        if (force === false) {
            this.set.delete(name)
            this._sync()
            return false
        }
        if (this.set.has(name)) {
            this.set.delete(name)
            this._sync()
            return false
        }
        this.set.add(name)
        this._sync()
        return true
    }

    contains(name) {
        return this.set.has(name)
    }
}

class MockElement {
    constructor(tagName, attrs = {}, parent = null) {
        this.tagName = tagName.toUpperCase()
        this._attrs = { ...attrs }
        this.parentNode = parent
        this.children = []
        this.listeners = new Map()
        this.value = attrs.value !== undefined ? String(attrs.value) : ''
        this.checked = Object.prototype.hasOwnProperty.call(attrs, 'checked')
        this.disabled = Object.prototype.hasOwnProperty.call(attrs, 'disabled')
        this.readOnly = Object.prototype.hasOwnProperty.call(attrs, 'readonly')
        this.hidden = Object.prototype.hasOwnProperty.call(attrs, 'hidden')
        this.open = false
        this.inputMode = attrs.inputmode || ''
        this.placeholder = attrs.placeholder || ''
        this.required = Object.prototype.hasOwnProperty.call(attrs, 'required')
        this.maxLength = attrs.maxlength !== undefined ? Number(attrs.maxlength) : -1
        this.minLength = attrs.minlength !== undefined ? Number(attrs.minlength) : -1
        this.focused = false
        this._textContent = ''
        this._innerHTMLWrites = 0
        this._innerHTML = ''
        this.classList = new MockClassList(this)
        this.dataset = {}

        for (const [key, val] of Object.entries(attrs)) {
            if (key.startsWith('data-')) {
                const camel = key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())
                this.dataset[camel] = val
            }
        }
    }

    get id() {
        return this._attrs.id || ''
    }

    get type() {
        if (this._attrs.type) return this._attrs.type.toLowerCase()
        if (this.tagName === 'BUTTON') return this._findForm() ? 'submit' : 'button'
        if (this.tagName === 'INPUT') return 'text'
        return ''
    }

    set type(val) {
        this._attrs.type = String(val)
    }

    get className() {
        return this._attrs.class || ''
    }

    set className(val) {
        this._attrs.class = String(val)
        this.classList = new MockClassList(this)
    }

    get textContent() {
        if (this._textContent) return this._textContent
        let acc = ''
        for (const child of this.children) {
            if (child && typeof child.textContent === 'string') {
                acc += child.textContent
            }
        }
        return acc
    }

    set textContent(val) {
        this._textContent = val === null || val === undefined ? '' : String(val)
    }

    get innerHTML() {
        return this._innerHTML
    }

    set innerHTML(val) {
        this._innerHTMLWrites += 1
        this._innerHTML = String(val || '')
    }

    appendChild(child) {
        if (!child) return child
        child.parentNode = this
        this.children.push(child)
        return child
    }

    append(...nodes) {
        for (const node of nodes) {
            if (node === null || node === undefined) continue
            if (typeof node === 'string' || typeof node === 'number') {
                const textEl = new MockElement('#text')
                textEl.textContent = String(node)
                this.appendChild(textEl)
            } else {
                this.appendChild(node)
            }
        }
    }

    replaceChildren(...nodes) {
        this.children = []
        for (const node of nodes) {
            if (node) this.appendChild(node)
        }
    }

    showModal() {
        this.open = true
    }

    close() {
        this.open = false
    }

    getAttribute(name) {
        const key = String(name).toLowerCase()
        if (key === 'hidden') return this.hidden ? '' : null
        return Object.prototype.hasOwnProperty.call(this._attrs, key) ? this._attrs[key] : null
    }

    setAttribute(name, val) {
        const key = String(name).toLowerCase()
        this._attrs[key] = String(val)
        if (key === 'hidden') this.hidden = true
        if (key === 'class') this.classList = new MockClassList(this)
    }

    removeAttribute(name) {
        const key = String(name).toLowerCase()
        delete this._attrs[key]
        if (key === 'hidden') this.hidden = false
        if (key === 'class') this.classList = new MockClassList(this)
    }

    hasAttribute(name) {
        const key = String(name).toLowerCase()
        if (key === 'hidden') return this.hidden
        return Object.prototype.hasOwnProperty.call(this._attrs, key)
    }

    focus() {
        this.focused = true
    }

    scrollIntoView() {
        this._scrolledIntoView = true
    }

    reset() {
        const limpar = (node) => {
            for (const child of node.children) {
                if (child.tagName === 'INPUT') {
                    if (child.type === 'checkbox' || child.type === 'radio') {
                        child.checked = Object.prototype.hasOwnProperty.call(child._attrs, 'checked')
                    } else {
                        child.value = child._attrs.value !== undefined ? String(child._attrs.value) : ''
                    }
                } else if (child.tagName === 'TEXTAREA') {
                    child.value = ''
                } else if (child.tagName === 'SELECT') {
                    const opts = child.children.filter((c) => c.tagName === 'OPTION')
                    const selectedOpt = opts.find((o) => o.hasAttribute('selected')) || opts[0]
                    child.value = selectedOpt
                        ? (selectedOpt._attrs.value !== undefined ? selectedOpt._attrs.value : selectedOpt.textContent)
                        : ''
                }
                limpar(child)
            }
        }
        limpar(this)
    }

    contains(other) {
        let cur = other
        while (cur) {
            if (cur === this) return true
            cur = cur.parentNode
        }
        return false
    }

    addEventListener(type, fn) {
        if (typeof fn !== 'function') return
        if (!this.listeners.has(type)) {
            this.listeners.set(type, [])
        }
        this.listeners.get(type).push(fn)
    }

    _findForm() {
        let cur = this.parentNode
        while (cur) {
            if (cur.tagName === 'FORM') return cur
            cur = cur.parentNode
        }
        return null
    }

    _matchesCompoundToken(token) {
        let resto = token.trim()
        if (!resto) return false

        let esperaChecked = false
        if (resto.endsWith(':checked')) {
            esperaChecked = true
            resto = resto.slice(0, -8)
        }
        if (esperaChecked && !this.checked) {
            return false
        }

        const attrMatch = resto.match(/\[([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/)
        if (attrMatch) {
            const [, attr, q1, q2, q3] = attrMatch
            const expectedVal = q1 ?? q2 ?? q3
            if (!this.hasAttribute(attr)) return false
            if (expectedVal !== undefined && this.getAttribute(attr) !== expectedVal) {
                return false
            }
            resto = resto.replace(attrMatch[0], '')
        }

        const idMatch = resto.match(/#([a-zA-Z0-9_-]+)/)
        if (idMatch) {
            if (this.id !== idMatch[1]) return false
            resto = resto.replace(idMatch[0], '')
        }

        const classMatches = resto.match(/\.([a-zA-Z0-9_-]+)/g) || []
        for (const clsToken of classMatches) {
            if (!this.classList.contains(clsToken.slice(1))) return false
            resto = resto.replace(clsToken, '')
        }

        if (resto) {
            if (this.tagName !== resto.toUpperCase()) return false
        }
        return true
    }

    _matchesChain(tokens) {
        const last = tokens[tokens.length - 1]
        if (!this._matchesCompoundToken(last)) return false
        if (tokens.length === 1) return true

        let idx = tokens.length - 2
        let ancestral = this.parentNode
        while (ancestral && idx >= 0) {
            if (typeof ancestral._matchesCompoundToken === 'function' && ancestral._matchesCompoundToken(tokens[idx])) {
                idx -= 1
            }
            ancestral = ancestral.parentNode
        }
        return idx < 0
    }

    querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null
    }

    querySelectorAll(selector) {
        const selectors = String(selector || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        const chains = selectors.map((s) => s.split(/\s+/).filter(Boolean))

        const found = []
        const walk = (node) => {
            for (const child of node.children) {
                if (!child || typeof child._matchesChain !== 'function') continue
                if (chains.some((chain) => child._matchesChain(chain))) {
                    found.push(child)
                }
                walk(child)
            }
        }
        walk(this)
        return found
    }

    async dispatchEvent(eventObj, doc) {
        const event = {
            type: eventObj.type,
            key: eventObj.key,
            shiftKey: Boolean(eventObj && eventObj.shiftKey),
            ctrlKey: Boolean(eventObj && eventObj.ctrlKey),
            metaKey: Boolean(eventObj && eventObj.metaKey),
            dataTransfer: eventObj && eventObj.dataTransfer,
            target: eventObj.target || this,
            defaultPrevented: false,
            propagationStopped: false,
            preventDefault() {
                this.defaultPrevented = true
            },
            stopPropagation() {
                this.propagationStopped = true
            },
        }

        const pending = []
        const handlers = this.listeners.get(event.type) || []
        for (const fn of handlers) {
            pending.push(Promise.resolve(fn(event)))
        }

        if (!event.propagationStopped && doc) {
            const docHandlers = doc.listeners.get(event.type) || []
            for (const fn of docHandlers) {
                pending.push(Promise.resolve(fn(event)))
            }
        }

        await Promise.all(pending)
        return event
    }

    async click(doc) {
        if (this.disabled) return null
        const ev = await this.dispatchEvent({ type: 'click', target: this }, doc)
        if (this.tagName === 'BUTTON' && this.type === 'submit' && !ev.defaultPrevented) {
            const form = this._findForm()
            if (form) {
                await form.dispatchEvent({ type: 'submit', target: form }, doc)
            }
        }
        return ev
    }
}

const VOID_TAGS = new Set(['meta', 'link', 'img', 'input', 'br', 'hr'])

function parseHtmlTree(html) {
    const root = new MockElement('HTML', {})
    const stack = [root]
    const scripts = []
    const metas = []

    const tokenRegex = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z0-9]+)((?:\s+[^>]*)?)\s*(\/?)>/g
    let lastIndex = 0
    let match

    while ((match = tokenRegex.exec(html)) !== null) {
        const textChunk = html.slice(lastIndex, match.index)
        if (textChunk && stack.length > 0) {
            const current = stack[stack.length - 1]
            if (current && !current._textContent) {
                const cleaned = decodeEntities(textChunk.replace(/\s+/g, ' ').trim())
                if (cleaned) current._textContent = cleaned
            }
        }
        lastIndex = tokenRegex.lastIndex

        if (match[0].startsWith('<!--')) continue

        if (match[1]) {
            const closeTag = match[1].toUpperCase()
            for (let i = stack.length - 1; i > 0; i -= 1) {
                if (stack[i].tagName === closeTag) {
                    const closedEl = stack[i]
                    if (closeTag === 'SELECT' && !closedEl.value) {
                        const opts = closedEl.children.filter((c) => c.tagName === 'OPTION')
                        const selectedOpt = opts.find((o) => o.hasAttribute('selected')) || opts[0]
                        if (selectedOpt) {
                            closedEl.value =
                                selectedOpt._attrs.value !== undefined
                                    ? selectedOpt._attrs.value
                                    : selectedOpt.textContent
                        }
                    }
                    stack.length = i
                    break
                }
            }
            continue
        }

        const tag = match[2].toLowerCase()
        const attrs = parseAttributes(match[3] || '')
        const selfClosing = Boolean(match[4]) || VOID_TAGS.has(tag)
        const parent = stack[stack.length - 1]
        const el = new MockElement(tag, attrs, parent)
        parent.children.push(el)

        if (tag === 'meta') metas.push(el)
        if (tag === 'script') scripts.push({ src: attrs.src || null, attrs })

        if (!selfClosing) {
            stack.push(el)
        }
    }

    return { root, scripts, metas }
}

function createMemoryStorage(initial = {}) {
    const store = new Map(Object.entries(initial).map(([k, v]) => [k, String(v)]))
    return {
        get length() {
            return store.size
        },
        key(idx) {
            return Array.from(store.keys())[idx] ?? null
        },
        getItem(k) {
            return store.has(k) ? store.get(k) : null
        },
        setItem(k, v) {
            store.set(String(k), String(v))
        },
        removeItem(k) {
            store.delete(String(k))
        },
        clear() {
            store.clear()
        },
    }
}

function atualizarCookieJar(cookieJar, setCookies) {
    if (!Array.isArray(setCookies)) return
    for (const rawLine of setCookies) {
        const partes = String(rawLine || '').split(';')
        const parPrincipal = partes[0] || ''
        const eqIdx = parPrincipal.indexOf('=')
        if (eqIdx <= 0) continue
        const nome = parPrincipal.slice(0, eqIdx).trim()
        const valor = parPrincipal.slice(eqIdx + 1).trim()
        const atributos = partes.slice(1).join(';').toLowerCase()
        const expirado =
            atributos.includes('max-age=0') ||
            atributos.includes('expires=thu, 01 jan 1970') ||
            valor === ''
        if (expirado) {
            cookieJar.delete(nome)
        } else {
            cookieJar.set(nome, valor)
        }
    }
}

function loadHtmlPage(relativeHtmlPath, options = {}) {
    const htmlPath = path.resolve(ROOT_DIR, relativeHtmlPath)
    const htmlDir = path.dirname(htmlPath)
    const htmlSource = fs.readFileSync(htmlPath, 'utf8')
    const { root, scripts, metas } = parseHtmlTree(htmlSource)

    const localStorage = createMemoryStorage(options.initialStorage || {})
    const sessionStorage = createMemoryStorage(options.initialSessionStorage || {})
    const cookieJar = options.cookieJar instanceof Map ? options.cookieJar : new Map()
    if (options.initialCookies && typeof options.initialCookies === 'object') {
        for (const [k, v] of Object.entries(options.initialCookies)) {
            cookieJar.set(String(k), String(v))
        }
    }
    const redirects = []
    const fetchCalls = []
    const alerts = []
    const windowListeners = new Map()
    let parsedPageUrl = null
    if (options.pageUrl) {
        try {
            parsedPageUrl = new URL(String(options.pageUrl))
        } catch (_err) {
            parsedPageUrl = null
        }
    }
    const hostname = options.hostname || (parsedPageUrl ? parsedPageUrl.hostname : 'localhost')
    const initialSearch = options.search ? String(options.search) : (parsedPageUrl ? parsedPageUrl.search : '')
    const initialHash = options.hash ? String(options.hash) : (parsedPageUrl ? parsedPageUrl.hash : '')

    let attachNodeMethods = null

    const document = {
        listeners: new Map(),
        get body() {
            return root.querySelector('body')
        },
        querySelector(selector) {
            return root.querySelector(selector)
        },
        querySelectorAll(selector) {
            return root.querySelectorAll(selector)
        },
        getElementById(id) {
            if (!id) return null
            return root.querySelector(`#${id}`)
        },
        createElement(tagName) {
            const el = new MockElement(tagName, {})
            if (attachNodeMethods) attachNodeMethods(el)
            return el
        },
        createTextNode(text) {
            return {
                nodeType: 3,
                textContent: text === null || text === undefined ? '' : String(text),
                parentNode: null,
                children: [],
            }
        },
        visibilityState: 'visible',
        addEventListener(type, fn) {
            if (typeof fn !== 'function') {
                throw new TypeError(`Listener inválido para evento '${type}'`)
            }
            if (!this.listeners.has(type)) {
                this.listeners.set(type, [])
            }
            this.listeners.get(type).push(fn)
        },
        async dispatchEvent(eventObj) {
            return root.dispatchEvent(eventObj, this)
        },
    }

    attachNodeMethods = (node) => {
        const origClick = node.click.bind(node)
        node.click = () => origClick(document)
        const origDispatch = node.dispatchEvent.bind(node)
        node.dispatchEvent = (ev) => origDispatch(ev, document)
        for (const child of node.children) {
            if (child && typeof child.click === 'function') {
                attachNodeMethods(child)
            }
        }
    }
    attachNodeMethods(root)

    let currentHref = `http://${hostname}:5500/${relativeHtmlPath}${initialSearch}${initialHash}`

    const locationObj = {
        hostname,
        origin: `http://${hostname}:5500`,
        search: initialSearch,
        hash: initialHash,
        get href() {
            return currentHref
        },
        set href(dest) {
            redirects.push(String(dest))
            currentHref = String(dest)
        },
        assign(dest) {
            redirects.push(String(dest))
            currentHref = String(dest)
        },
    }

    const windowObj = {
        SHIMA_API_URL: options.apiUrl !== undefined ? options.apiUrl : 'http://localhost:3000',
        location: locationObj,
        visibilityState: 'visible',
        addEventListener(type, fn) {
            if (typeof fn !== 'function') return
            if (!windowListeners.has(type)) {
                windowListeners.set(type, [])
            }
            windowListeners.get(type).push(fn)
        },
        async dispatchEvent(eventObj) {
            const list = windowListeners.get(eventObj.type) || []
            for (const fn of list) {
                await Promise.resolve(fn(eventObj))
            }
        },
    }

    const realFetch = globalThis.fetch
    let activeFetches = 0
    async function wrappedFetch(url, init = {}) {
        activeFetches += 1
        try {
            const urlStr = String(url)
            const jsHeaders = { ...(init.headers || {}) }
            const transportHeaders = { ...jsHeaders }

            // Registra os headers exatamente como o JS passou ao fetch (Cookie é anexado só no transporte, como no navegador)
            fetchCalls.push({ url: urlStr, init: { ...init, headers: jsHeaders } })

            if (!urlStr.startsWith('https://viacep.com.br/') && init.credentials === 'include' && cookieJar.size > 0) {
                const cookiePairs = Array.from(cookieJar.entries()).map(([k, v]) => `${k}=${v}`)
                transportHeaders.Cookie = cookiePairs.join('; ')
            }

            const fetchInit = { ...init, headers: transportHeaders }

            if (options.viaCepHandler && urlStr.startsWith('https://viacep.com.br/')) {
                return await options.viaCepHandler(urlStr, fetchInit)
            }

            const isLocalHttp = urlStr.startsWith('http://127.0.0.1:') || urlStr.startsWith('http://localhost:')
            const response = isLocalHttp
                ? await fastLocalHttpFetch(urlStr, fetchInit, realFetch)
                : await realFetch(urlStr, fetchInit)
            if (response && response.headers && typeof response.headers.getSetCookie === 'function') {
                atualizarCookieJar(cookieJar, response.headers.getSetCookie())
            }
            return response
        } finally {
            activeFetches = Math.max(0, activeFetches - 1)
        }
    }

    const safeSetTimeout = (fn, ms, ...args) => {
        const timer = setTimeout(fn, ms, ...args)
        if (timer && typeof timer.unref === 'function') {
            timer.unref()
        }
        return timer
    }

    const safeSetInterval = (fn, ms, ...args) => {
        const timer = setInterval(fn, ms, ...args)
        if (timer && typeof timer.unref === 'function') {
            timer.unref()
        }
        return timer
    }

    const eventSources = []
    class MockEventSource {
        constructor(url, init = {}) {
            this.url = String(url)
            this.withCredentials = Boolean(init && init.withCredentials)
            this.readyState = 0
            this.onopen = null
            this.onmessage = null
            this.onerror = null
            this._listeners = new Map()
            this._req = null
            this._res = null
            this._closed = false
            eventSources.push(this)
            this._connect()
        }

        addEventListener(type, fn) {
            if (typeof fn !== 'function') return
            if (!this._listeners.has(type)) this._listeners.set(type, [])
            this._listeners.get(type).push(fn)
        }

        removeEventListener(type, fn) {
            const list = this._listeners.get(type)
            if (!list) return
            const idx = list.indexOf(fn)
            if (idx !== -1) list.splice(idx, 1)
        }

        _emit(type, ev) {
            if (this._closed && type !== 'error') return
            if (type === 'open' && typeof this.onopen === 'function') this.onopen(ev)
            if (type === 'message' && typeof this.onmessage === 'function') this.onmessage(ev)
            if (type === 'error' && typeof this.onerror === 'function') this.onerror(ev)
            const list = this._listeners.get(type)
            if (list) {
                for (const fn of list.slice()) {
                    try {
                        fn(ev)
                    } catch (_e) {
                        // noop
                    }
                }
            }
        }

        _connect() {
            let parsedUrl
            try {
                parsedUrl = new URL(this.url)
            } catch (_err) {
                this.readyState = 2
                safeSetTimeout(() => this._emit('error', { type: 'error', target: this }), 5)
                return
            }
            const headers = { Accept: 'text/event-stream' }
            if (this.withCredentials && cookieJar.size > 0) {
                headers.Cookie = Array.from(cookieJar.entries())
                    .map(([k, v]) => `${k}=${v}`)
                    .join('; ')
            }
            const req = http.request(parsedUrl, { method: 'GET', headers }, (res) => {
                this._res = res
                if (this._closed) {
                    res.destroy()
                    return
                }
                if (res.statusCode !== 200) {
                    this.readyState = 2
                    res.resume()
                    this._emit('error', { type: 'error', status: res.statusCode, target: this })
                    return
                }
                this.readyState = 1
                this._emit('open', { type: 'open', target: this })

                let buffer = ''
                res.setEncoding('utf8')
                res.on('data', (chunk) => {
                    if (this._closed) return
                    buffer += chunk.replace(/\r\n/g, '\n')
                    let idx = buffer.indexOf('\n\n')
                    while (idx !== -1) {
                        const raw = buffer.slice(0, idx)
                        buffer = buffer.slice(idx + 2)
                        if (raw.trim() && !raw.startsWith(':')) {
                            let evType = 'message'
                            let lastEventId = ''
                            const dataLines = []
                            for (const line of raw.split('\n')) {
                                if (line.startsWith('event:')) evType = line.slice(6).trim()
                                else if (line.startsWith('id:')) lastEventId = line.slice(3).trim()
                                else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
                            }
                            if (dataLines.length > 0) {
                                this._emit(evType, {
                                    type: evType,
                                    data: dataLines.join('\n'),
                                    lastEventId,
                                    target: this,
                                })
                            }
                        }
                        idx = buffer.indexOf('\n\n')
                    }
                })
                res.on('end', () => {
                    if (!this._closed) {
                        this.readyState = 0
                        this._emit('error', { type: 'error', target: this })
                    }
                })
                res.on('close', () => {
                    if (!this._closed) {
                        this.readyState = 0
                        this._emit('error', { type: 'error', target: this })
                    }
                })
                res.on('error', () => {
                    if (!this._closed) {
                        this.readyState = 0
                        this._emit('error', { type: 'error', target: this })
                    }
                })
            })
            req.on('socket', (sock) => {
                if (sock && typeof sock.unref === 'function') sock.unref()
            })
            req.on('error', () => {
                if (!this._closed) {
                    this.readyState = 0
                    this._emit('error', { type: 'error', target: this })
                }
            })
            req.end()
            this._req = req
        }

        close() {
            this._closed = true
            this.readyState = 2
            if (this._req) {
                try { this._req.destroy() } catch (_e) { /* noop */ }
            }
            if (this._res) {
                try { this._res.destroy() } catch (_e) { /* noop */ }
            }
        }
    }
    MockEventSource.CONNECTING = 0
    MockEventSource.OPEN = 1
    MockEventSource.CLOSED = 2
    windowObj.EventSource = MockEventSource

    const context = vm.createContext({
        window: windowObj,
        document,
        localStorage,
        sessionStorage,
        fetch: wrappedFetch,
        EventSource: MockEventSource,
        alert: (msg) => alerts.push(String(msg)),
        console: options.console || { log() {}, warn() {}, error() {} },
        TextEncoder,
        TextDecoder,
        Uint8Array,
        atob,
        btoa,
        URL,
        URLSearchParams,
        setTimeout: safeSetTimeout,
        clearTimeout,
        setInterval: safeSetInterval,
        clearInterval,
        Promise,
        Number,
        String,
        Boolean,
        Array,
        Object,
        JSON,
        Math,
        Date,
        Error,
        TypeError,
    })

    const loadedScripts = []
    for (const script of scripts) {
        if (!script.src) continue
        const scriptFile = path.resolve(htmlDir, script.src)
        const code = fs.readFileSync(scriptFile, 'utf8')
        vm.runInContext(code, context, { filename: scriptFile })
        loadedScripts.push(path.relative(ROOT_DIR, scriptFile).split(path.sep).join('/'))
    }

    async function flushAsync(delayMs = 25) {
        const effectiveDelay = process.platform === 'win32' ? delayMs + 35 : delayMs
        await new Promise((resolve) => setTimeout(resolve, effectiveDelay))
        if (delayMs >= 65 && activeFetches > 0) {
            const deadline = Date.now() + Math.max(effectiveDelay * 4, 450)
            while (Date.now() < deadline) {
                if (activeFetches === 0) {
                    await new Promise((resolve) => setTimeout(resolve, 10))
                    if (activeFetches === 0) break
                } else {
                    await new Promise((resolve) => setTimeout(resolve, 10))
                }
            }
        }
    }

    async function waitFor(predicate, { timeoutMs = 2500, intervalMs = 25 } = {}) {
        const deadline = Date.now() + timeoutMs
        while (Date.now() < deadline) {
            if (predicate()) return true
            await new Promise((resolve) => setTimeout(resolve, intervalMs))
        }
        return Boolean(predicate())
    }

    return {
        htmlSource,
        root,
        metas,
        scripts,
        loadedScripts,
        document,
        window: windowObj,
        localStorage,
        sessionStorage,
        cookieJar,
        redirects,
        fetchCalls,
        eventSources,
        closeEventSources() {
            for (const es of eventSources) {
                es.close()
            }
        },
        alerts,
        context,
        flushAsync,
        waitFor,
        async setInput(selector, valor) {
            const el = document.querySelector(selector)
            if (!el) throw new Error(`Elemento não encontrado: ${selector}`)
            el.value = valor
            await el.dispatchEvent({ type: 'input', target: el })
            if (el.tagName === 'SELECT') {
                await el.dispatchEvent({ type: 'change', target: el })
            }
        },
        submitForm(selector = 'form') {
            const form = document.querySelector(selector)
            if (!form) throw new Error(`Formulário não encontrado: ${selector}`)
            return form.dispatchEvent({ type: 'submit', target: form })
        },
    }
}

module.exports = {
    ROOT_DIR,
    loadHtmlPage,
}
