const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = (file) => readFileSync(path.join(__dirname, '../src', file), 'utf8');
const quietConsole = { log() {}, error() {} };

function chatClient() {
  const timers = new Map();
  let nextTimer = 0;
  class Socket {
    constructor() { Socket.current = this; }
    send(message) { this.lastMessage = JSON.parse(message); }
    close() { this.onclose?.(); }
  }
  const context = {
    WebSocket: Socket,
    process: { env: { API_URL: 'https://chat.example' } },
    console: quietConsole,
    setTimeout(callback, delay) {
      timers.set(++nextTimer, { callback, delay });
      return nextTimer;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(source('services/WebSocketApiService.js').replace(
    'export default new WebSocketApiService();',
    'this.service = new WebSocketApiService();'
  ), context);
  return {
    service: context.service,
    timers,
    async send(callbacks = {}) {
      const connected = context.service.connect();
      Socket.current.onopen();
      await connected;
      await context.service.sendMessage({ id: 'akane' }, 'Ciao', callbacks);
      return Socket.current;
    },
  };
}

test('a backend error ends the pending chat instead of leaving it waiting', async () => {
  const client = chatClient();
  let error;
  const socket = await client.send({ onError: (value) => { error = value; } });
  socket.onmessage({ data: JSON.stringify({ streaming: true }) });
  socket.onmessage({ data: JSON.stringify({ error: 'Database unavailable' }) });
  assert.equal(error.message, 'Database unavailable');
  assert.equal(client.timers.size, 0);
});

test('a lost connection and a silent server both release the pending chat', async () => {
  for (const failure of ['close', 'timeout']) {
    const client = chatClient();
    let failures = 0;
    const socket = await client.send({ onError: () => { failures += 1; } });
    if (failure === 'close') socket.close();
    else [...client.timers.values()][0].callback();
    assert.equal(failures, 1, failure);
    assert.equal(client.timers.size, 0, failure);
    client.service.disconnect();
    assert.equal(failures, 1, 'intentional disconnect must not report another error');
  }
});

test('successful streaming preserves text and game events, without a late timeout', async () => {
  const client = chatClient();
  const events = [];
  const socket = await client.send({
    onChunk: (text) => events.push(text),
    onMessage: (text) => events.push(text),
    onGameEvent: (event) => events.push(event),
    onError: () => assert.fail('Unexpected chat error'),
  });
  socket.onmessage({ data: JSON.stringify({ chunk: 'Ciao' }) });
  socket.onmessage({ data: JSON.stringify({ response: 'Ciao', streaming: false, game_event: 'victory' }) });
  assert.deepEqual(events, ['Ciao', 'Ciao', 'victory']);
  assert.equal(client.timers.size, 0);
});

test('a failed send rejects so the dialogue can use its HTTP fallback', async () => {
  const client = chatClient();
  const socket = await client.send();
  client.service.clearResponseTimer();
  socket.send = () => { throw new Error('Socket is closed'); };
  await assert.rejects(client.service.sendMessage({ id: 'akane' }, 'Ciao'), /Socket is closed/);
  assert.equal(client.timers.size, 0);
});

test('the dialogue reaches the fallback after a server error and becomes usable again', async () => {
  let fallbackCalls = 0;
  let disconnected = false;
  const context = {
    console: quietConsole,
    setTimeout,
    clearTimeout,
    ApiService: { async sendMessage(character, message) {
      assert.equal(character.id, 'akane');
      assert.equal(message, 'Ciao');
      fallbackCalls += 1;
      return 'Akane non riesce a rispondere. Riprova tra poco.';
    } },
    WebSocketApiService: {
      async connect() {},
      async sendMessage(character, message, callbacks) {
        callbacks.onError(new Error('Database unavailable'));
      },
      disconnect() { disconnected = true; },
    },
  };
  vm.runInNewContext(source('classes/DialogueManager.js')
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default DialogueManager;', 'this.DialogueManager = DialogueManager;'), context);
  const manager = new context.DialogueManager({});
  manager.activePhilosopher = { id: 'akane', name: 'Akane' };
  manager.currentMessage = 'Ciao';
  manager.dialogueBox = { setSpeaker() {} };
  let displayed = '';
  manager.streamText = async (text) => { displayed = text; };
  await manager.handleWebSocketMessage();
  assert.equal(fallbackCalls, 1);
  assert.match(displayed, /Riprova tra poco/);
  assert.equal(manager.isStreaming, false);
  assert.equal(manager.isTyping, false);
  assert.equal(disconnected, true);
});
