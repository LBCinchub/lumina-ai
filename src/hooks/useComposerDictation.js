// One-shot composer dictation (restored Dec 29 2026 on Tarek's yes).
// Minimal: browser SpeechRecognition, one recognition per tap, final
// transcript appended to the composer. No restart timer, no watchdog,
// no loop, no coupling to the live call.
//
// Deliberately NOT the old hook name: tests/liveVoice.test.js asserts
// the old file stays deleted, and the old call loop must not be revived.
// The SpeechRecognition driving logic lives in the plain factory
// createOneShotDictation so it is unit-testable without a DOM; the React
// hook below is a thin wrapper that mirrors its listening state.

import { useEffect, useRef, useState } from 'react';

/**
 * @typedef {Object} OneShotDictationOptions
 * @property {string} [lang='en-US'] - Recognition language.
 * @property {(transcript: string) => void} [onTranscript] - Called once with
 *   the trimmed final transcript of a successful recognition.
 * @property {(error: string) => void} [onError] - Called with a short
 *   human-readable error when recognition fails or is unsupported.
 * @property {(listening: boolean) => void} [onListeningChange] - Called on
 *   every listening state transition.
 */

/**
 * @typedef {Object} OneShotDictation
 * @property {boolean} supported - Whether the browser exposes
 *   SpeechRecognition.
 * @property {() => boolean} isListening - True while a recognition is in flight.
 * @property {() => void} start - Begin one recognition. No-op while already
 *   listening; reports unsupported via onError when unavailable.
 * @property {() => void} stop - Abort the in-flight recognition, if any.
 * @property {() => void} dispose - Abort any in-flight recognition (unmount
 *   cleanup). No restart, no retry.
 */

/** @returns {any} The browser window, or undefined outside a browser. */
function getWindow() {
  return typeof window !== 'undefined' ? window : undefined;
}

/** @returns {any} The SpeechRecognition constructor, or null when absent. */
function getSpeechRecognitionConstructor() {
  const win = getWindow();
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

/**
 * Plain one-shot dictation driver (no React). One recognition per start(),
 * stops on result/end/error, never restarts itself.
 *
 * @param {OneShotDictationOptions} options
 * @returns {OneShotDictation}
 */
export function createOneShotDictation({ lang = 'en-US', onTranscript, onError, onListeningChange } = {}) {
  const SR = getSpeechRecognitionConstructor();
  /** @type {any} */
  let rec = null;
  let listening = false;

  const setListening = (next) => {
    if (next === listening) return;
    listening = next;
    onListeningChange?.(next);
  };

  const clear = () => {
    rec = null;
    setListening(false);
  };

  function start() {
    if (listening || rec) return;
    if (!SR) {
      onError?.('Dictation is not supported in this browser.');
      return;
    }
    /** @type {any} */
    const recognition = new SR();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    rec = recognition;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      clear();
      if (String(transcript).trim()) onTranscript?.(String(transcript).trim());
    };
    recognition.onerror = (event) => {
      clear();
      const kind = event?.error || 'unknown';
      onError?.(
        kind === 'not-allowed' || kind === 'service-not-allowed'
          ? 'Microphone access is blocked for dictation.'
          : 'Dictation didn\u2019t catch that \u2014 try again.',
      );
    };
    recognition.onend = () => {
      // onend also fires after onresult/onerror; only clear here if this
      // recognition is still the live one (e.g. silence timeout).
      if (rec === recognition) clear();
    };
    try {
      recognition.start();
    } catch {
      clear();
      onError?.('Dictation didn\u2019t catch that \u2014 try again.');
    }
  }

  function stop() {
    const current = rec;
    rec = null;
    setListening(false);
    if (current) {
      try {
        current.abort();
      } catch {
        /* already finished */
      }
    }
  }

  return {
    supported: Boolean(SR),
    isListening: () => listening,
    start,
    stop,
    dispose: stop,
  };
}

/**
 * @typedef {Object} ComposerDictationOptions
 * @property {string} [lang='en-US'] - Recognition language.
 * @property {(transcript: string) => void} [onTranscript] - Called once with
 *   the trimmed final transcript of a successful recognition.
 * @property {(error: string) => void} [onError] - Called with a short
 *   human-readable error when recognition fails or is unsupported.
 */

/**
 * @typedef {Object} ComposerDictation
 * @property {boolean} supported - Whether the browser exposes
 *   SpeechRecognition.
 * @property {boolean} listening - True while a recognition is in flight.
 * @property {() => void} start - Begin one recognition.
 * @property {() => void} stop - Abort the in-flight recognition, if any.
 */

/**
 * Minimal one-shot dictation for the chat composer.
 *
 * @param {ComposerDictationOptions} options
 * @returns {ComposerDictation}
 */
export function useComposerDictation({ lang = 'en-US', onTranscript, onError } = {}) {
  const [listening, setListening] = useState(false);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const dictationRef = useRef(null);
  if (dictationRef.current === null) {
    dictationRef.current = createOneShotDictation({
      lang,
      onTranscript: (t) => onTranscriptRef.current?.(t),
      onError: (e) => onErrorRef.current?.(e),
      onListeningChange: setListening,
    });
  }
  const dictation = dictationRef.current;

  // Abort any in-flight recognition on unmount — no restart, no retry.
  useEffect(() => () => dictation.dispose(), [dictation]);

  return {
    supported: dictation.supported,
    listening,
    start: dictation.start,
    stop: dictation.stop,
  };
}
