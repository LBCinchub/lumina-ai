import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Regression: "voice call, she just answer me once" — the mic must come
// back after every turn until hang-up/mute, not only via TTS callbacks.
test('call mic restarts after a submitted sentence, not only after silence', () => {
  const s = read('src/hooks/useSpeechInput.js');
  assert.ok(s.includes('continuous = false'), 'continuous is opt-in (composer stays one-shot)');
  const onend = s.slice(s.indexOf('rec.onend'), s.indexOf('rec.onerror'));
  assert.ok(onend.includes('onAutoSubmitRef.current(text)'));
  assert.ok(onend.includes('if (continuous)') && onend.includes('scheduleRestart(250)'),
    'submitted sentence in a call schedules the next listen');
  assert.ok(onend.includes('shouldRestartRef.current = false'),
    'one-shot dictation stops cleanly after sending');
});

test('transient speech-service errors retry with backoff in a call', () => {
  const s = read('src/hooks/useSpeechInput.js');
  assert.ok(s.includes("continuous && e.error === 'network'"), 'network drop is transient in a call');
  assert.ok(s.includes('failuresRef.current <= 10'), 'retries are capped');
  assert.ok(s.includes('timerRef'), 'onerror+onend cannot double-book a restart');
  assert.ok(s.includes('clearTimeout(timerRef.current)'), 'stop() cancels a pending restart');
});

test('call provider: continuous mic, queued turns, watchdog', () => {
  const s = read('src/components/call/CallProvider.jsx');
  assert.ok(s.includes('continuous: true'));
  assert.ok(s.includes('queuedTurnRef'), 'words said while she thinks are queued, not dropped');
  assert.ok(s.includes('isFiller(text)'), 'waiting sounds do not become a turn');
  assert.ok(s.includes('setInterval') && s.includes('micRef.current?.restart()'),
    'watchdog revives a dead mic during an unmuted call');
  assert.ok(s.includes("queuedTurnRef.current = ''"), 'queue cleared on start/end call');
});
