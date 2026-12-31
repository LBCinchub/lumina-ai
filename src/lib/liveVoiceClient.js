// liveVoiceClient.js — GPT-Live WebRTC client for lbchub.site.
//
// Framework-free, no dependencies, no keys: the caller supplies
// mintSession, which calls the Base44 liveVoiceSession function — the
// browser never sees OPENAI_API_KEY or LBC_API_KEY.
//
// Flow: getUserMedia -> RTCPeerConnection -> createDataChannel("oai-events")
// -> createOffer -> setLocalDescription -> wait for ICE gathering to
// complete -> mintSession({ sdp }) -> setRemoteDescription(answer).
// Live audio then flows browser <-> OpenAI directly. When the model needs
// LBC data it sends session.delegation.created; the caller handles it by
// calling the surface's existing chat backend and answering with
// appendDelegationResult(), which the model speaks aloud.
//
// Event names verified against OpenAI's GPT-Live docs Dec 28, 2026:
// session.started, session.closed, session.delegation.created,
// session.input_transcript.delta, session.output_transcript.delta.
// VERIFY DURING BUILD: the exact session.*.completed event names, the
// session.commentary.append wire shape (delegation_id + plain-string
// content, <=500 tokens), and that closing the peer connection ends the
// session cleanly. The client is written to degrade gracefully if a
// completed event never arrives (it also flushes transcripts on
// delegation and on end).
//
// Differences from the build package's canonical client (this PR):
// - onAssistantSpeakingChange: fires while the model is speaking, so the
//   call UI can show a calm Speaking state instead of guessing.
// - onConnectionStateChange + getConnectionState(): the call UI watches
//   for a dropped connection (for example after the app was hidden or
//   the phone locked) and reconnects once when it returns.
// - Remote audio is attached to a persistent Audio element (autoplay,
//   playsInline) instead of relying on the peer connection alone, so the
//   session is a real media playback session iOS Safari can keep alive
//   while the call is visible. resumeAudio() re-attempts playback after
//   the app returns to the foreground. This is best effort: iOS Safari
//   still suspends the page (and its mic) when the app is backgrounded
//   or the phone is locked, so the call cannot be relied on to continue
//   indefinitely in the background — see the PR body for what the
//   platform actually permits.

/**
 * @typedef {Object} LiveVoiceMintResult
 * @property {string} sessionId
 * @property {string} sdpAnswer
 * @property {string} [expiresAt]
 * @property {string} [model]
 * @property {string} [voice]
 */

/**
 * @typedef {Object} LiveVoiceOptions
 * @property {(args: { sdp: string, voice: string, instructions: string }) => Promise<LiveVoiceMintResult>} [mintSession] - Mints the live session server-side; the browser never sees a key. Optional in the type because the function throws at runtime when it is missing or not a function.
 * @property {string} [voice]
 * @property {string} [instructions]
 * @property {(status: string) => void} [onStatus] - 'requesting-mic' | 'connecting' | 'live' | 'ended' | 'error'
 * @property {(text: string) => void} [onUserTranscript] - final user turn text
 * @property {(text: string) => void} [onAssistantTranscript] - final assistant turn text
 * @property {(args: { delegationId: string, userText: string }) => void} [onDelegation] - caller must answer via appendDelegationResult()
 * @property {(args: { code: string, message: string }) => void} [onError] - caller falls back to text chat
 * @property {(speaking: boolean) => void} [onAssistantSpeakingChange]
 * @property {(connectionState: string) => void} [onConnectionStateChange]
 */

/**
 * @typedef {Object} LiveVoiceSession
 * @property {() => void} end
 * @property {(on: boolean) => void} mute
 * @property {(delegationId: string, text: string, opts?: { speak?: boolean }) => boolean} appendDelegationResult
 * @property {() => Promise<void>} resumeAudio
 * @property {() => string} getConnectionState
 * @property {{ status: string } | 'error'} state
 */

const START_TIMEOUT_MS = 20_000;
const ICE_GATHER_TIMEOUT_MS = 5_000;
const MAX_DELEGATION_CHARS = 2_000; // ~500 tokens; the model paraphrases

// The GPT-Live WebRTC guide's connection sequence: set the local
// description, wait for ICE candidate gathering to finish, THEN send
// the offer. An offer sent immediately after createOffer() carries no
// candidates, so the minted session has nothing to connect media to.
// Bounded: if gathering stalls, send what we have rather than hanging
// in "connecting" forever.
function waitForIceGathering(pc) {
  if (!pc || pc.iceGatheringState === "complete" || typeof pc.addEventListener !== "function") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener?.("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish, ICE_GATHER_TIMEOUT_MS);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

/**
 * @param {LiveVoiceOptions} [options]
 * @returns {LiveVoiceSession}
 */
export function createLiveVoiceSession({
  mintSession, // async ({ sdp, voice, instructions }) => { sessionId, sdpAnswer, expiresAt, model, voice }
  voice = "marin",
  instructions = "",
  onStatus = () => {}, // 'requesting-mic' | 'connecting' | 'live' | 'ended' | 'error'
  onUserTranscript = () => {}, // final user turn text
  onAssistantTranscript = () => {}, // final assistant turn text
  onDelegation = () => {}, // ({ delegationId, userText }) — caller must answer via appendDelegationResult()
  onError = () => {}, // ({ code, message }) — caller falls back to text chat
  onAssistantSpeakingChange = () => {}, // (speaking: boolean)
  onConnectionStateChange = () => {}, // (connectionState: string)
} = {}) {
  if (typeof mintSession !== "function") {
    throw new Error("liveVoiceClient: mintSession is required");
  }
  if (typeof RTCPeerConnection === "undefined") {
    queueMicrotask(() =>
      onError({ code: "webrtc-unsupported", message: "This browser does not support live voice." }),
    );
    return { end: () => {}, mute: () => {}, appendDelegationResult: () => false, resumeAudio: () => Promise.resolve(), getConnectionState: () => "closed", state: "error" };
  }

  let pc = null;
  let dc = null;
  let stream = null;
  // playsInline is a real browser property on the media element; TS's DOM
  // lib only declares it on HTMLVideoElement, hence the annotation.
  /** @type {(HTMLAudioElement & { playsInline?: boolean }) | null} */
  let audioEl = null;
  let ended = false;
  let muted = false;
  let userBuf = "";
  let assistantBuf = "";
  let startTimer = null;
  let lastUserText = "";

  const state = { status: "idle" };
  const setStatus = (s) => {
    state.status = s;
    onStatus(s);
  };
  const fail = (code, message) => {
    if (ended) return;
    end();
    onError({ code, message });
  };
  const flushUser = () => {
    const text = userBuf.trim();
    userBuf = "";
    if (text) {
      lastUserText = text;
      onUserTranscript(text);
    }
  };
  const flushAssistant = () => {
    const text = assistantBuf.trim();
    assistantBuf = "";
    if (text) onAssistantTranscript(text);
  };

  const handleChannelMessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return; // ignore non-JSON frames
    }
    switch (msg.type) {
      case "session.started":
        clearTimeout(startTimer);
        startTimer = null;
        setStatus("live");
        break;
      case "session.closed":
        end();
        break;
      case "session.delegation.created": {
        const id = msg.delegation?.id || msg.delegation_id || "";
        flushUser(); // the user just finished speaking
        if (id) onDelegation({ delegationId: id, userText: lastUserText });
        break;
      }
      case "session.input_transcript.delta":
        userBuf += msg.delta ?? msg.text ?? "";
        break;
      case "session.output_transcript.delta":
        assistantBuf += msg.delta ?? msg.text ?? "";
        onAssistantSpeakingChange(true);
        break;
      case "session.input_transcript.completed":
        flushUser();
        break;
      case "session.output_transcript.completed":
        flushAssistant();
        onAssistantSpeakingChange(false);
        break;
      default:
        break; // ignore anything else
    }
  };

  const start = async () => {
    setStatus("requesting-mic");
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (error) {
      fail(
        "mic-denied",
        error?.name === "NotAllowedError"
          ? "Microphone access was denied. Allow it for this site, then try again."
          : "Could not open the microphone.",
      );
      return;
    }
    setStatus("connecting");
    try {
      pc = new RTCPeerConnection();
      for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
      pc.ontrack = (event) => {
        try {
          if (!audioEl) {
            audioEl = new Audio();
            audioEl.autoplay = true;
            audioEl.playsInline = true;
          }
          audioEl.srcObject = event.streams[0] || new MediaStream([event.track]);
          audioEl.play().catch(() => {});
        } catch { /* playback resumes on return to foreground */ }
      };
      pc.onconnectionstatechange = () => {
        try {
          onConnectionStateChange(pc.connectionState);
        } catch { /* status only */ }
      };
      dc = pc.createDataChannel("oai-events");
      dc.onmessage = handleChannelMessage;
      dc.onclose = () => end();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc);
      const minted = await mintSession({
        sdp: pc.localDescription?.sdp || offer.sdp,
        voice,
        instructions,
      });
      if (!minted?.sdpAnswer) throw new Error("live session mint returned no SDP answer");
      await pc.setRemoteDescription({ type: "answer", sdp: minted.sdpAnswer });
      // If OpenAI never confirms the session started, fail cleanly rather
      // than sitting in "connecting" forever.
      startTimer = setTimeout(() => {
        fail("session-timeout", "Live voice did not start. Try again or type instead.");
      }, START_TIMEOUT_MS);
    } catch (error) {
      fail(
        "session-failed",
        error?.message || "Live voice could not start. Try again or type instead.",
      );
    }
  };

  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(startTimer);
    startTimer = null;
    flushUser();
    flushAssistant();
    onAssistantSpeakingChange(false);
    try {
      dc?.close();
    } catch { /* already closed */ }
    try {
      pc?.close();
    } catch { /* already closed */ }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch { /* already stopped */ }
      }
      stream = null;
    }
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
      } catch { /* already stopped */ }
      audioEl = null;
    }
    if (state.status !== "error") setStatus("ended");
  };

  const mute = (on) => {
    muted = !!on;
    if (stream) {
      for (const track of stream.getAudioTracks()) track.enabled = !muted;
    }
  };

  // Re-attempt remote audio playback (for example after the app returns
  // to the foreground). Best effort: returns a promise that may reject
  // if the browser still refuses playback.
  const resumeAudio = () => {
    if (!audioEl) return Promise.resolve();
    return audioEl.play().catch(() => {});
  };

  const getConnectionState = () => pc?.connectionState || "closed";

  // Answer a delegation the model raised. text is the result from the
  // surface's chat backend (already the reply the user should hear).
  // speak=true -> session.commentary.append (the model speaks it aloud);
  // speak=false -> session.thinking.append (quiet context only).
  // Returns false when there is no open channel (caller: fall back to
  // showing the text in the chat instead).
  const appendDelegationResult = (delegationId, text, { speak = true } = {}) => {
    if (!dc || dc.readyState !== "open" || !delegationId) return false;
    const content = String(text || "").slice(0, MAX_DELEGATION_CHARS);
    if (!content.trim()) return false;
    try {
      dc.send(
        JSON.stringify({
          type: speak ? "session.commentary.append" : "session.thinking.append",
          delegation_id: delegationId,
          content,
        }),
      );
      return true;
    } catch {
      return false;
    }
  };

  start();
  return { end, mute, appendDelegationResult, resumeAudio, getConnectionState, state };
}
