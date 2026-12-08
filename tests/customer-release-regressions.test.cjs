const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const test = require('node:test')
const { runInNewContext } = require('node:vm')
const ts = require('typescript')

// Exercise the production code with native modules and the backend replaced by test doubles.
function loadModule(name, dependencies, globals = {}) {
  const filename = resolve(__dirname, '../src/lib', name + '.ts')
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = { exports: {} }
  runInNewContext(outputText, {
    exports: module.exports,
    require: id => {
      assert.ok(Object.hasOwn(dependencies, id), 'Unexpected import ' + id)
      return dependencies[id]
    },
    ...globals,
  }, { filename })
  return module.exports
}

test('booking chat reads private PDFs and sends each type with the deployed API fields', async () => {
  const attachmentHelpers = loadModule('chat-attachment', {
    expo: {},
    'expo-file-system': {},
    'react-native': { Platform: { OS: 'web' } },
  })
  const row = { id: '10', sender_id: 4, body: 'invoice.pdf', sent: '1763900000000', document_name: 'invoice.pdf' }
  const calls = []
  const chat = loadModule('chat', {
    'expo-crypto': { randomUUID: () => 'example-message' },
    './chat-attachment': attachmentHelpers,
    './helpy-api': {
      helpyApiUrl: path => 'https://example.invalid/v1/' + path,
      request: async (path, options) => {
        calls.push({ path, options })
        if (path === 'booking-chats/7') return {
          own_id: 4, can_send: true, document_upload_limit_kb: 10240,
          messages: [row, { ...row, id: '11', photo: true, document_name: null, body: '' }],
        }
        if (options.multipart?.document) return row
        return { ...row, id: '12', body: options.json?.body || '', document_name: null, photo: Boolean(options.multipart?.image) }
      },
    },
  })
  const thread = await chat.getChatMessages('7')
  assert.equal(thread.documentUploadLimitKb, 10240)
  assert.equal(thread.messages[0].attachment.uri, 'https://example.invalid/v1/booking-chats/7/messages/10/document')
  assert.equal(thread.messages[0].attachment.name, 'invoice.pdf')
  assert.equal(thread.messages[0].body, '')
  assert.equal(thread.messages[1].photoUrl, 'https://example.invalid/v1/booking-chats/7/messages/11/photo')
  assert.ok(thread.messages[1].privatePhoto)

  const pdf = attachmentHelpers.makeChatAttachment('', 'invoice.pdf', new Blob(['PDF data'], { type: 'application/pdf' }))
  const photo = attachmentHelpers.makeChatAttachment('file:///photo.png', 'photo.png', new Blob(['photo data'], { type: 'image/png' }))
  const sentPdf = await chat.sendChatMessage('7', chat.createChatMessage('4', '', pdf), pdf)
  const sentPhoto = await chat.sendChatMessage('7', chat.createChatMessage('4', '', photo), photo)
  const sentText = await chat.sendChatMessage('7', chat.createChatMessage('4', 'Hello'))
  assert.deepEqual(Object.keys(calls[1].options.multipart), ['client_id', 'body', 'document'])
  assert.deepEqual(Object.keys(calls[2].options.multipart), ['client_id', 'body', 'image'])
  assert.strictEqual(calls[1].options.multipart.document, pdf)
  assert.strictEqual(calls[2].options.multipart.image, photo)
  assert.equal(sentPdf.type, 'file')
  assert.equal(sentPhoto.type, 'image')
  assert.equal(sentText.type, 'text')
  assert.equal(sentText.body, 'Hello')

  assert.throws(() => attachmentHelpers.makeChatAttachment('', 'archive.zip', new Blob(['zip'])), /file-type/)
  assert.throws(() => attachmentHelpers.makeChatAttachment('', 'invoice.pdf', new Blob([new Uint8Array(1025)]), 1), /pdf-size/)
  assert.throws(() => attachmentHelpers.makeChatAttachment('', 'photo.png', { size: 5 * 1024 * 1024 + 1, type: 'image/png' }), /photo-size/)
})

test('PDF download attaches authorization and downloads through the app', async () => {
  const actions = []
  const link = { click: () => actions.push('clicked') }
  const { openChatDocument } = loadModule('open-chat-document', {
    'react-native': { Platform: { OS: 'web' } },
  }, {
    AbortSignal,
    fetch: async (uri, options) => {
      actions.push(uri, options.headers.Authorization, options.cache)
      return new Response(new Blob(['PDF data'], { type: 'application/pdf' }))
    },
    document: { createElement: () => link },
    URL: { createObjectURL: () => 'blob:example', revokeObjectURL: uri => actions.push(uri) },
    setTimeout: callback => callback(),
  })
  await openChatDocument('https://example.invalid/v1/booking-chats/7/messages/10/document', '../sample', 'test-token')
  assert.deepEqual(actions, [
    'https://example.invalid/v1/booking-chats/7/messages/10/document', 'Bearer test-token', 'no-store', 'clicked', 'blob:example',
  ])
  assert.equal(link.href, 'blob:example')
  assert.match(link.download, /\.pdf$/)
})

test('legacy private Home cache is dropped and a late request cannot restore it after sign-out', async () => {
  let disk = JSON.stringify({
    'home:12:en': { at: Date.now(), value: { addresses: ['old private address'] } },
    'categories:en': { at: Date.now(), value: ['Cleaning'] },
  })
  const scheduled = new Set()
  const { cachedResource, clearApiCache, invalidateApiCache } = loadModule('api-cache', {
    'expo-file-system': {},
    'react-native': { Platform: { OS: 'web' } },
  }, {
    localStorage: {
      getItem: () => disk,
      setItem: (_key, value) => { disk = value },
      removeItem: () => { disk = null },
    },
    setTimeout: callback => { scheduled.add(callback); return callback },
    clearTimeout: callback => scheduled.delete(callback),
  })
  const categories = await cachedResource('categories:en', 60000, async () => { throw new Error('Already cached') })
  assert.deepEqual(Array.from(categories), ['Cleaning'])
  assert.doesNotMatch(disk, /old private address/)
  assert.match(disk, /Cleaning/)

  let finishHome
  const oldHome = cachedResource('home:12:en', 60000, () => new Promise(resolve => { finishHome = resolve }), { persist: true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(typeof finishHome, 'function')
  await cachedResource('categories:ar', 60000, async () => ['التنظيف'], { persist: true })
  await clearApiCache()
  finishHome({ addresses: ['late private address'] })
  await assert.rejects(oldHome, /session changed/)
  scheduled.forEach(write => write())
  assert.equal(disk, null)
  assert.deepEqual(await cachedResource('home:12:en', 60000, async () => []), [])

  let finishAddress
  const oldAddress = cachedResource('addresses:12:en', 60000, () => new Promise(resolve => { finishAddress = resolve }))
  await new Promise(resolve => setImmediate(resolve))
  invalidateApiCache('addresses:')
  assert.equal(await cachedResource('addresses:12:en', 60000, async () => 'current'), 'current')
  finishAddress('stale')
  await oldAddress
  assert.equal(await cachedResource('addresses:12:en', 60000, async () => 'unexpected reload'), 'current')
})
