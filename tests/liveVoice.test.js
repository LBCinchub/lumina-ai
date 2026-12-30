// tests/liveVoice.test.js — live voice rebuild (GPT-Live) invariants + mocked flow.
//
// Run: npx vitest run tests/liveVoice.test.js
// No network, no live OpenAI calls, no keys: the WebRTC peer connection,
// the data channel, getUserMedia and the session mint are all mocked.
// The 20s start timer is always cleared (session.started, end, or fail),
// so no test leaves a timer hanging. Every session created is ended in
// afterEach, even when a test fails midway.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
// Forbidden old-stack words appear in explanatory comments (CallProvider
// lines 16-17, liveVoiceClient header), so absence checks run on code
// with comments stripped, not on the raw file.
const stripComments = (src) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => {
      const i = line.indexOf('//');
      return i === -1 ? line : line.slice(0, i);
    })
    .join('\n');

// ---------------------------------------------------------------------------
// Mocks (installed before the dynamic import, per test)
// ---------------------------------------------------------------------------

class MockAudio {
  static instances = [];
  constructor() {
    MockAudio.instances.push(this);
    this.playCalls = 0;
    this.autoplay = false;
    this.playsInline = false;
    this.srcObject = null;
  }
  play() {
    this.playCalls += 1;
    return Promise.resolve();
  }
  pause() {}
}

class MockMediaStream {
  constructor(tracks = []) {
    this.tracks = tracks;
  }
}

function makeTrack() {
  return { kind: 'audio', enabled: true, stop: vi.fn() };
}

function makeStream() {
  const track = makeTrack();
  return {
    getAudioTracks: () => [track],
    getTracks: () => [track],
    __track: track,
  };
}

function makeChannel() {
  const channel = {
    readyState: 'open',
    send: vi.fn(),
    onmessage: null,
    onclose: null,
  };
  channel.close = vi.fn(() => {
    channel.readyState = 'closed';
  });
  return channel;
}

class MockRTCPeerConnection {
  static instances = [];
  constructor() {
    MockRTCPeerConnection.instances.push(this);
    this.connectionState = 'connected';
    this.tracks = [];
    this.ontrack = null;
    this.onconnectionstatechange = null;
    this.channel = makeChannel();
  }
  addTrack(track) {
    this.tracks.push(track);
  }
  createDataChannel(label) {
    this.dataChannelLabel = label;
    return this.channel;
  }
  async createOffer() {
    return { type: 'offer', sdp: 'v=0\r\no=mock\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' };
  }
  async setLocalDescription(desc) {
    this.localDescription = desc;
  }
  async setRemoteDescription(desc) {
    this.remoteDescription = desc;
  }
  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }
}

const emit = (channel, msg) => channel.onmessage?.({ data: JSON.stringify(msg) });
const flush = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

// ---------------------------------------------------------------------------
// Per-test setup
// ---------------------------------------------------------------------------

let createLiveVoiceSession;
let mintSession;
let getUserMedia;
let stream;
const sessions = [];

beforeEach(async () => {
  MockRTCPeerConnection.instances = [];
  MockAudio.instances = [];
  stream = makeStream();
  getUserMedia = vi.fn(async () => stream);
  mintSession = vi.fn(async ({ sdp, voice, instructions }) => ({
    sessionId: 'sess_test_1',
    sdpAnswer: 'v=0\r\no=mock-answer\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',
    expiresAt: '2026-12-29T02:00:00Z',
    model: 'gpt-live-1.2',
    voice,
  }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('RTCPeerConnection', MockRTCPeerConnection);
  vi.stubGlobal('Audio', MockAudio);
  vi.stubGlobal('MediaStream', MockMediaStream);
  ({ createLiveVoiceSession } = await import('../src/lib/liveVoiceClient.js'));
});

afterEach(() => {
  for (const s of sessions.splice(0)) {
    try {
      s.end();
    } catch {
      /* already ended */
    }
  }
  vi.unstubAllGlobals();
});

function startSession(opts = {}) {
  const handlers = {
    onStatus: vi.fn(),
    onUserTranscript: vi.fn(),
    onAssistantTranscript: vi.fn(),
    onDelegation: vi.fn(),
    onError: vi.fn(),
    onAssistantSpeakingChange: vi.fn(),
    onConnectionStateChange: vi.fn(),
    ...(opts.handlers || {}),
  };
  const session = createLiveVoiceSession({
    mintSession: opts.mintSession || mintSession,
    voice: opts.voice ?? 'marin',
    instructions: opts.instructions ?? 'test instructions',
    ...handlers,
  });
  sessions.push(session);
  return { session, handlers };
}

async function startLive(opts = {}) {
  const started = startSession(opts);
  await vi.waitFor(() => expect(mintSession).toHaveBeenCalled());
  await flush();
  const pc = MockRTCPeerConnection.instances[0];
  emit(pc.channel, { type: 'session.started' });
  await flush();
  return { ...started, pc };
}

// ---------------------------------------------------------------------------
// (1) Source-grep invariants — the old stack is gone from the roots
// ---------------------------------------------------------------------------

describe('live voice rebuild — source invariants', () => {
  test('CallProvider uses the live client; old voice stack is gone', () => {
    const src = stripComments(read('src/components/call/CallProvider.jsx'));
    expect(src).toContain('createLiveVoiceSession');
    expect(src).toContain('startLiveCall');
    expect(src).toContain('twinInstructions');
    for (const banned of [
      'useSpeechInput',
      'SpeechRecognition',
      'watchdog',
      'submitTurn',
      'useSpeechOutput',
      'useVoiceOnset',
      'useCallTurns',
      'isFiller',
    ]) {
      expect(src, banned).not.toContain(banned);
    }
  });

  test('old voice files are deleted', () => {
    for (const p of [
      'src/hooks/useSpeechInput.js',
      'src/hooks/useVoiceOnset.js',
      'src/hooks/useCallTurns.js',
      'src/components/chat/CallCaption.jsx',
      'src/components/chat/CallTypeBox.jsx',
      'src/components/chat/LiveCallOverlay.jsx',
      'src/tests/callTurns.test.js',
      'src/tests/bargeIn.test.js',
    ]) {
      expect(existsSync(path.join(ROOT, p)), p).toBe(false);
    }
  });

  test('live client handles delegation with the 500-token cap, no keys', () => {
    const src = read('src/lib/liveVoiceClient.js');
    const code = stripComments(src);
    expect(src).toContain('session.delegation.created');
    expect(src).toContain('session.commentary.append');
    expect(src).toContain('session.thinking.append');
    expect(src).toContain('MAX_DELEGATION_CHARS = 2_000');
    expect(src).toContain('START_TIMEOUT_MS = 20_000');
    expect(src).toContain('createDataChannel("oai-events")');
    // The browser client never sees a key and never calls the network
    // itself — mintSession is injected by the caller. (The key names
    // appear only in the header comment, which is stripped above.)
    expect(code).not.toContain('LBC_API_KEY');
    expect(code).not.toContain('OPENAI_API_KEY');
    expect(code).not.toContain('fetch(');
  });

  test('liveVoiceSession function mints server-side with LBC_API_KEY', () => {
    const entry = 'base44/functions/liveVoiceSession/entry.ts';
    expect(existsSync(path.join(ROOT, entry))).toBe(true);
    const src = read(entry);
    expect(src).toContain("secrets.get('LBC_API_KEY')");
    expect(src).toContain('Authorization: `Bearer ${key}`');
    expect(src).toContain('/live/session');
    expect(src).toContain('sdpAnswer');
  });
});

// ---------------------------------------------------------------------------
// (2) Mocked WebRTC client flow — no live OpenAI call
// ---------------------------------------------------------------------------

describe('liveVoiceClient — mocked WebRTC flow', () => {
  test('starts a session: mic, offer, mint, answer, live', async () => {
    const { session, handlers } = startSession();
    await vi.waitFor(() => expect(mintSession).toHaveBeenCalledTimes(1));
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    const pc = MockRTCPeerConnection.instances[0];
    expect(pc.dataChannelLabel).toBe('oai-events');
    const mintArg = mintSession.mock.calls[0][0];
    expect(mintArg.voice).toBe('marin');
    expect(mintArg.instructions).toBe('test instructions');
    expect(typeof mintArg.sdp).toBe('string');
    await vi.waitFor(() => expect(pc.remoteDescription).toBeDefined());
    expect(pc.remoteDescription).toEqual({
      type: 'answer',
      sdp: expect.stringContaining('mock-answer'),
    });
    expect(handlers.onStatus.mock.calls.map((c) => c[0])).toContain('connecting');
    emit(pc.channel, { type: 'session.started' });
    await flush();
    expect(session.state.status).toBe('live');
    expect(handlers.onStatus).toHaveBeenCalledWith('live');
    expect(session.getConnectionState()).toBe('connected');
  });

  test('transcripts: input and output deltas flush on completed', async () => {
    const { handlers, pc } = await startLive();
    emit(pc.channel, { type: 'session.input_transcript.delta', delta: 'hello ' });
    emit(pc.channel, { type: 'session.input_transcript.delta', delta: 'world' });
    emit(pc.channel, { type: 'session.input_transcript.completed' });
    expect(handlers.onUserTranscript).toHaveBeenCalledWith('hello world');
    emit(pc.channel, { type: 'session.output_transcript.delta', delta: 'Hi ' });
    expect(handlers.onAssistantSpeakingChange).toHaveBeenCalledWith(true);
    emit(pc.channel, { type: 'session.output_transcript.delta', delta: 'there' });
    emit(pc.channel, { type: 'session.output_transcript.completed' });
    expect(handlers.onAssistantTranscript).toHaveBeenCalledWith('Hi there');
    expect(handlers.onAssistantSpeakingChange).toHaveBeenCalledWith(false);
  });

  test('delegation: created -> onDelegation -> commentary.append (and thinking)', async () => {
    const { session, handlers, pc } = await startLive();
    emit(pc.channel, { type: 'session.input_transcript.delta', delta: 'what is the weather' });
    emit(pc.channel, { type: 'session.input_transcript.completed' });
    emit(pc.channel, { type: 'session.delegation.created', delegation: { id: 'del_1' } });
    expect(handlers.onDelegation).toHaveBeenCalledWith({
      delegationId: 'del_1',
      userText: 'what is the weather',
    });
    expect(session.appendDelegationResult('del_1', 'Sunny, 21 degrees.', { speak: true })).toBe(true);
    expect(pc.channel.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'session.commentary.append',
        delegation_id: 'del_1',
        content: 'Sunny, 21 degrees.',
      }),
    );
    expect(session.appendDelegationResult('del_2', 'context only', { speak: false })).toBe(true);
    expect(pc.channel.send).toHaveBeenLastCalledWith(
      JSON.stringify({
        type: 'session.thinking.append',
        delegation_id: 'del_2',
        content: 'context only',
      }),
    );
    // 500-token cap: content is sliced to 2000 chars.
    const long = 'x'.repeat(5000);
    expect(session.appendDelegationResult('del_3', long)).toBe(true);
    const sent = JSON.parse(pc.channel.send.mock.calls.at(-1)[0]);
    expect(sent.content.length).toBe(2000);
    expect(sent.type).toBe('session.commentary.append');
    // Guards: no id, empty text, closed channel.
    expect(session.appendDelegationResult('', 'hello')).toBe(false);
    expect(session.appendDelegationResult('del_4', '   ')).toBe(false);
    pc.channel.readyState = 'closed';
    expect(session.appendDelegationResult('del_5', 'hello')).toBe(false);
  });

  test('mute toggles the mic track; end() closes everything', async () => {
    const { session, handlers, pc } = await startLive();
    const track = stream.__track;
    session.mute(true);
    expect(track.enabled).toBe(false);
    session.mute(false);
    expect(track.enabled).toBe(true);
    await expect(session.resumeAudio()).resolves.toBeUndefined();
    session.end();
    expect(pc.closed).toBe(true);
    expect(pc.channel.readyState).toBe('closed');
    expect(track.stop).toHaveBeenCalled();
    expect(session.state.status).toBe('ended');
    expect(handlers.onStatus).toHaveBeenCalledWith('ended');
    expect(session.getConnectionState()).toBe('closed');
    expect(session.appendDelegationResult('del_9', 'hello')).toBe(false);
    expect(() => session.end()).not.toThrow(); // idempotent
  });

  test('remote audio attaches to a persistent Audio element on track', async () => {
    const { session, pc } = await startLive();
    expect(MockAudio.instances.length).toBe(0);
    pc.ontrack?.({ streams: [{ id: 'remote-stream' }], track: { kind: 'audio' } });
    await flush();
    expect(MockAudio.instances.length).toBe(1);
    const audio = MockAudio.instances[0];
    expect(audio.autoplay).toBe(true);
    expect(audio.playsInline).toBe(true);
    expect(audio.srcObject).toEqual({ id: 'remote-stream' });
    expect(audio.playCalls).toBe(1);
    await expect(session.resumeAudio()).resolves.toBeUndefined();
    expect(audio.playCalls).toBe(2);
  });

  test('mic denied -> mic-denied error, no mint, no peer connection', async () => {
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' }),
    );
    const { handlers } = startSession();
    await vi.waitFor(() => expect(handlers.onError).toHaveBeenCalled());
    expect(handlers.onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'mic-denied' }),
    );
    expect(handlers.onError.mock.calls[0][0].message).toContain(
      'Microphone access was denied',
    );
    expect(mintSession).not.toHaveBeenCalled();
    expect(MockRTCPeerConnection.instances.length).toBe(0);
  });

  test('mint failure -> session-failed error', async () => {
    const { handlers } = startSession({
      mintSession: vi.fn(async () => {
        throw new Error('upstream down');
      }),
    });
    await vi.waitFor(() => expect(handlers.onError).toHaveBeenCalled());
    expect(handlers.onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'session-failed' }),
    );
  });

  test('no RTCPeerConnection -> webrtc-unsupported, safe handle', async () => {
    vi.stubGlobal('RTCPeerConnection', undefined);
    const onError = vi.fn();
    const session = createLiveVoiceSession({ mintSession, onError });
    sessions.push(session);
    await flush();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'webrtc-unsupported' }),
    );
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(session.state).toBe('error');
    expect(session.getConnectionState()).toBe('closed');
    expect(session.appendDelegationResult('del_1', 'hi')).toBe(false);
    expect(() => session.end()).not.toThrow();
    expect(() => session.mute(true)).not.toThrow();
  });

  test('mintSession is required', () => {
    expect(() => createLiveVoiceSession({})).toThrow(
      'liveVoiceClient: mintSession is required',
    );
    expect(() => createLiveVoiceSession()).toThrow(
      'liveVoiceClient: mintSession is required',
    );
  });
});

// ---------------------------------------------------------------------------
// (3) Composer dictation + Hear me restore (Dec 29, Tarek's yes)
// ---------------------------------------------------------------------------
//
// The dictation driving logic is the plain factory createOneShotDictation
// (the React hook is a thin wrapper), so the mocked-SpeechRecognition
// paths are exercised directly: one recognition per tap, continuous=false,
// transcript appended once, error path, unsupported path, stop/dispose.

class MockSpeechRecognition {
  static instances = [];
  constructor() {
    MockSpeechRecognition.instances.push(this);
    this.lang = '';
    this.continuous = true; // browser default; the hook must set false
    this.interimResults = true;
    this.maxAlternatives = 0;
    this.startCalls = 0;
    this.abortCalls = 0;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
  }
  start() {
    this.startCalls += 1;
  }
  abort() {
    this.abortCalls += 1;
  }
  emitResult(transcript) {
    this.onresult?.({ results: [[{ transcript }]] });
  }
  emitError(error) {
    this.onerror?.({ error });
  }
  emitEnd() {
    this.onend?.();
  }
}

describe('composer dictation — one-shot, no loop', () => {
  beforeEach(() => {
    MockSpeechRecognition.instances = [];
    vi.stubGlobal('window', { SpeechRecognition: MockSpeechRecognition });
  });

  test('one recognition per tap: continuous=false, en-US, transcript once', async () => {
    const { createOneShotDictation } = await import(
      '../src/hooks/useComposerDictation.js'
    );
    const onTranscript = vi.fn();
    const onError = vi.fn();
    const onListeningChange = vi.fn();
    const d = createOneShotDictation({ onTranscript, onError, onListeningChange });
    expect(d.supported).toBe(true);
    d.start();
    expect(MockSpeechRecognition.instances.length).toBe(1);
    const rec = MockSpeechRecognition.instances[0];
    expect(rec.continuous).toBe(false);
    expect(rec.interimResults).toBe(false);
    expect(rec.lang).toBe('en-US');
    expect(rec.startCalls).toBe(1);
    expect(onListeningChange).toHaveBeenCalledWith(true);
    expect(d.isListening()).toBe(true);
    // A second tap while listening starts nothing new — no restart, no loop.
    d.start();
    expect(MockSpeechRecognition.instances.length).toBe(1);
    rec.emitResult('  book the tire change  ');
    expect(onTranscript).toHaveBeenCalledTimes(1);
    expect(onTranscript).toHaveBeenCalledWith('book the tire change');
    expect(onError).not.toHaveBeenCalled();
    expect(onListeningChange).toHaveBeenCalledWith(false);
    expect(d.isListening()).toBe(false);
    // onend after the result restarts nothing and re-reports nothing.
    rec.emitEnd();
    expect(MockSpeechRecognition.instances.length).toBe(1);
    expect(onTranscript).toHaveBeenCalledTimes(1);
  });

  test('error path: message reported, listening stops, no transcript', async () => {
    const { createOneShotDictation } = await import(
      '../src/hooks/useComposerDictation.js'
    );
    const onTranscript = vi.fn();
    const onError = vi.fn();
    const d = createOneShotDictation({ onTranscript, onError });
    d.start();
    const rec = MockSpeechRecognition.instances[0];
    rec.emitError('not-allowed');
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(
      'Microphone access is blocked for dictation.',
    );
    expect(onTranscript).not.toHaveBeenCalled();
    expect(d.isListening()).toBe(false);
    // A generic recognition failure gets the generic message, still no crash.
    d.start();
    const rec2 = MockSpeechRecognition.instances[1];
    rec2.emitError('no-speech');
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenLastCalledWith(
      'Dictation didn\u2019t catch that \u2014 try again.',
    );
    expect(d.isListening()).toBe(false);
  });

  test('stop() aborts in flight; dispose() aborts on unmount', async () => {
    const { createOneShotDictation } = await import(
      '../src/hooks/useComposerDictation.js'
    );
    const d = createOneShotDictation({ onTranscript: vi.fn(), onError: vi.fn() });
    d.start();
    const rec = MockSpeechRecognition.instances[0];
    d.stop();
    expect(rec.abortCalls).toBe(1);
    expect(d.isListening()).toBe(false);
    // stop() with nothing in flight is a safe no-op.
    expect(() => d.stop()).not.toThrow();
    // dispose() (the hook's unmount cleanup) aborts a live recognition and
    // leaves no orphaned instance running.
    d.start();
    const rec2 = MockSpeechRecognition.instances[1];
    d.dispose();
    expect(rec2.abortCalls).toBe(1);
    expect(d.isListening()).toBe(false);
  });

  test('unsupported browser: supported=false, start reports it, nothing starts', async () => {
    const { createOneShotDictation } = await import(
      '../src/hooks/useComposerDictation.js'
    );
    vi.stubGlobal('window', {});
    const onTranscript = vi.fn();
    const onError = vi.fn();
    const d = createOneShotDictation({ onTranscript, onError });
    expect(d.supported).toBe(false);
    d.start();
    expect(onError).toHaveBeenCalledWith(
      'Dictation is not supported in this browser.',
    );
    expect(onTranscript).not.toHaveBeenCalled();
    expect(MockSpeechRecognition.instances.length).toBe(0);
    expect(d.isListening()).toBe(false);
  });

  test('webkit-prefixed constructor is used when the standard one is absent', async () => {
    const { createOneShotDictation } = await import(
      '../src/hooks/useComposerDictation.js'
    );
    vi.stubGlobal('window', { webkitSpeechRecognition: MockSpeechRecognition });
    const onTranscript = vi.fn();
    const d = createOneShotDictation({ onTranscript });
    expect(d.supported).toBe(true);
    d.start();
    expect(MockSpeechRecognition.instances.length).toBe(1);
    MockSpeechRecognition.instances[0].emitResult('hello');
    expect(onTranscript).toHaveBeenCalledWith('hello');
  });

  test('Composer wires the hook; Hear me calls speakLbcVoice', () => {
    const composer = read('src/components/chat/Composer.jsx');
    expect(composer).toContain('useComposerDictation');
    expect(composer).toContain('Mic');
    expect(composer).not.toContain('useSpeechInput');
    const welcome = read('src/components/chat/WelcomeMoment.jsx');
    expect(welcome).toContain('Hear me');
    expect(welcome).toContain('speakLbcVoice');
    expect(welcome).toContain('unlockLbcVoice');
    expect(welcome).toContain('Volume2');
    // The restored hook file exists; the old deleted hook stays deleted.
    expect(existsSync(path.join(ROOT, 'src/hooks/useComposerDictation.js'))).toBe(true);
    expect(existsSync(path.join(ROOT, 'src/hooks/useSpeechInput.js'))).toBe(false);
  });
});
