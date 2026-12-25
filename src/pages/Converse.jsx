import React, { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useSearchParams } from 'react-router-dom';
import ChatHistoryDrawer from '@/components/chat/ChatHistoryDrawer';
import ChatContextDrawer from '@/components/chat/ChatContextDrawer';
import ChatHeader from '@/components/chat/ChatHeader';
import ChatEmptyState from '@/components/chat/ChatEmptyState';
import MessageBubble from '@/components/chat/MessageBubble';
import ReplyProgress from '@/components/chat/ReplyProgress';
import Composer from '@/components/chat/Composer';
import ChatSidebar from '@/components/chat/ChatSidebar';
import AssistantModePicker from '@/components/chat/AssistantModePicker';
import BrandLogo from '@/components/brand/BrandLogo';
import JumpToLatest from '@/components/chat/JumpToLatest';
import { useChatScroll } from '@/hooks/useChatScroll';
import { useChatDraft } from '@/hooks/useChatDraft';
import ContextSelector from '@/components/converse/ContextSelector';
import DeepSearchDialog from '@/components/research/DeepSearchDialog';
import DocumentDialog from '@/components/documents/DocumentDialog';
import { useExportPDF } from '@/hooks/useExportPDF';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { useCallTurns } from '@/hooks/useCallTurns';
import { useVoiceOnset } from '@/hooks/useVoiceOnset';
import LiveCallOverlay from '@/components/chat/LiveCallOverlay';
import ExportDialog from '@/components/chat/ExportDialog';
import ImageStudio from '@/components/twin/ImageStudio';
import PluginLibrary from '@/components/plugins/PluginLibrary';
import EmailWorkspace from '@/components/email/EmailWorkspace';
import { useTwinLearning } from '@/components/twin/useTwinLearning';
import { takeConnectReturn } from '@/lib/connectorHandoff';
import { shouldLaugh } from '@/lib/avatarMood';
import BrowserPanel from '@/components/chat/BrowserPanel';
import { parseBrowserIntent } from '@/lib/webBrowser';
import { parseGitHubIntent, formatGitHubSummary, invokeGitHubOverview } from '@/lib/githubIntent';

const OPENERS = [
  "What are you circling right now?",
  "Where's the friction today?",
  "Name the thing you're avoiding.",
  "What shifted since we last spoke?"
];

export default function Converse() {
  const [searchParams, setSearchParams] = useSearchParams();
  const convoIdFromUrl = searchParams.get('c');

  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const isSendingRef = useRef(false);
  const [isLoadingConvos, setIsLoadingConvos] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailFocus, setEmailFocus] = useState(null);
  const [contextOpen, setContextOpen] = useState(false);
  const [hasContext, setHasContext] = useState(null);
  const [opener] = useState(() => OPENERS[Math.floor(Math.random() * OPENERS.length)]);
  const [currentContext, setCurrentContext] = useState('yours');
  const [sisterMessages, setSisterMessages] = useState([]);
  const [selectedContext, setSelectedContext] = useState({ documents: [], conversations: [] });

  const activeIdRef = useRef(null);
  const [sendingConvoId, setSendingConvoId] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(null); // null = checking
  const [voiceMode, setVoiceMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const [micError, setMicError] = useState(null);
  const [callReply, setCallReply] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const lastSpokenIdRef = useRef(null);
  const voiceModeRef = useRef(false);
  const startMicRef = useRef(null);
  const composerRef = useRef(null);
  const { speak, stop: stopSpeaking, speaking, unlock: unlockSpeech, getSpoken } = useSpeechOutput();
  const [imageOpen, setImageOpen] = useState(false);
  const [deepSearchOpen, setDeepSearchOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [browserPanel, setBrowserPanel] = useState(null); // {url, key}
  const { logInteraction } = useTwinLearning();

  // Wire composerRef to startMicRef once available
  useEffect(() => {
    startMicRef.current = () => composerRef.current?.start();
  }, []);

  // In voice mode the mic runs for the whole call: while she thinks, so the
  // caller can keep talking, and while she speaks, so they can cut in.
  const restartMicRef = useRef(null);
  useEffect(() => {
    // A muted call never reopens the mic, whatever the turn logic asks for.
    restartMicRef.current = () => {
      if (!mutedRef.current) composerRef.current?.restart();
    };
  }, []);

  const loadConversations = useCallback(async () => {
    setIsLoadingConvos(true);
    const data = await base44.entities.Conversation.list('-last_message_at', 50);
    setConversations(data);
    setIsLoadingConvos(false);
    return data;
  }, []);

  const loadMessages = useCallback(async (convoId) => {
    if (!convoId) {
      setMessages([]);
      return;
    }
    setIsLoadingMessages(true);
    const data = await base44.entities.Message.filter({ conversation_id: convoId }, 'created_date', 200);
    // Attachment metadata is display-only: a failure here must not block the thread.
    const attachmentRows = await base44.entities.MessageAttachment
      .filter({ conversation_id: convoId }, 'created_date', 200)
      .catch(() => []);
    const byMessage = new Map();
    for (const row of attachmentRows) {
      if (!row?.message_id) continue;
      const list = byMessage.get(row.message_id) || [];
      list.push(row);
      byMessage.set(row.message_id, list);
    }
    const withAttachments = data.map(m => (byMessage.has(m.id) ? { ...m, attachments: byMessage.get(m.id) } : m));
    // Ignore a late load for a thread the user already left.
    if (activeIdRef.current !== convoId) return;
    setMessages(withAttachments);
    setIsLoadingMessages(false);
  }, []);

  useEffect(() => {
    base44.auth.isAuthenticated().then(authed => {
      setIsAuthenticated(authed);
      if (authed) {
        loadConversations();
        base44.entities.UserContext.list().then(ctxs => setHasContext(ctxs.length > 0));
      }
    });
  }, [loadConversations]);

  useEffect(() => {
    if (convoIdFromUrl) {
      // Only reload if it's genuinely a different conversation (not the one we just created)
      if (convoIdFromUrl !== activeIdRef.current) {
        activeIdRef.current = convoIdFromUrl;
        setActiveId(convoIdFromUrl);
        loadMessages(convoIdFromUrl);
      }
    } else {
      activeIdRef.current = null;
      setActiveId(null);
      setMessages([]);
    }
  }, [convoIdFromUrl, loadMessages]);

  // Back from a provider's consent screen: confirm the connection on the server
  // and land in the same conversation it was started from.
  useEffect(() => {
    const pending = takeConnectReturn();
    if (!pending?.conversation_id) return;
    base44.functions
      .invoke('connectors', { action: 'confirm', conversation_id: pending.conversation_id, service: pending.service })
      .then(() => {
        const convoId = pending.conversation_id;
        if (activeIdRef.current === convoId) loadMessages(convoId);
        else setSearchParams({ c: convoId }, { replace: true });
      })
      .catch(() => {});
  }, [loadMessages, setSearchParams]);

  const { scrollRef, contentRef, onScroll, atBottom, hasNew, pin } = useChatScroll(messages.length, activeId);
  useChatDraft(activeId || 'new', input, setInput);

  // Each send has its own token; Stop clears it so a late reply or error from
  // that send is ignored here (the server copy shows when the thread reloads).
  const sendTokenRef = useRef(null);
  const stopWaiting = () => {
    const convoId = sendingConvoId;
    sendTokenRef.current = null;
    isSendingRef.current = false;
    setIsSending(false);
    setSendingConvoId(null);
    if (activeIdRef.current === convoId) {
      setMessages(prev => [...prev, {
        id: 'note-' + Date.now(), role: 'assistant', conversation_id: convoId,
        content: 'Stopped waiting for this reply. If LBC AI finishes it, it will be in this thread the next time you open it.',
      }]);
    }
  };


  // Keep ref in sync so callbacks don't close over stale voiceMode
  useEffect(() => { voiceModeRef.current = voiceMode; }, [voiceMode]);

  // Say a reply in the call, also as a caption so it can be read with the
  // sound off. When each reply is said is decided by useCallTurns below.
  const speakReply = useCallback((msg) => {
    setCallReply(String(msg.content).startsWith('__IMAGE__') ? '' : msg.content);
    speak(msg.content, () => {
      // Lumina finished speaking naturally — restart mic if not already running
      if (voiceModeRef.current && restartMicRef.current) {
        restartMicRef.current();
      }
    });
    // Listen while she talks too, so the caller can interrupt her.
    restartMicRef.current?.();
  }, [speak]);

  const handleSelect = (id) => {
    setSearchParams({ c: id });
    setSidebarOpen(false);
  };

  const handleNew = () => {
    setSearchParams({});
    setSidebarOpen(false);
  };

  const handleContextChange = async (contextData) => {
    if (contextData.contextType === 'yours') {
      setCurrentContext('yours');
      setMessages(messages);
    } else if (contextData.contextType === 'sister') {
      setCurrentContext('sister');
      const conv = contextData.conversation;
      setSisterMessages(conv.messages || []);
    }
  };

  const handleSubmit = async (rawText, attachments = []) => {
    const text = rawText?.trim() || '';
    if (!text && !attachments.length) return;
    if (isSendingRef.current) return;

    if (speaking) stopSpeaking();

    // GitHub intent answered from the user's connected account — never a
    // Google search, never "I can't". Fix requests get the governed
    // branch+PR path explained; writes need explicit approval.
    const ghIntent = !attachments.length && parseGitHubIntent(text);
    if (ghIntent && ghIntent.action !== 'open' && ghIntent.action !== 'fix') {
      const now = Date.now();
      setMessages(prev => [...prev,
        { id: 'tmp-' + now, role: 'user', content: text, conversation_id: activeIdRef.current, fresh: true },
        { id: 'assistant-' + now, role: 'assistant', fresh: true, conversation_id: activeIdRef.current, content: 'Checking your GitHub…' },
      ]);
      pin();
      const data = ghIntent.action === 'connect'
        ? { connected: false, state: 'missing' }
        : await invokeGitHubOverview((n, p) => base44.functions.invoke(n, p));
      const reply = formatGitHubSummary(data);
      setMessages(prev => prev.map(m => m.id === 'assistant-' + now ? { ...m, content: reply } : m));
      pin();
      return;
    }

    // Browser intent opens the embedded browser panel right in chat —
    // the agent has a browser and never says it can't open one.
    const browserIntent = !attachments.length && parseBrowserIntent(text);
    if (browserIntent) {
      const now = Date.now();
      setBrowserPanel({ url: browserIntent.url, key: now });
      setMessages(prev => [...prev,
        { id: 'tmp-' + now, role: 'user', content: text, conversation_id: activeIdRef.current, fresh: true },
        { id: 'assistant-' + now, role: 'assistant', fresh: true, conversation_id: activeIdRef.current,
          content: `Browser open — ${browserIntent.url} is loading in the panel below. Tell me a site or a search and I'll open it here.` },
      ]);
      pin();
      return;
    }

    let convoId = activeIdRef.current || activeId;
    const isNew = !convoId;

    const fileUrls = attachments.map(a => a.url);
    const attachmentMeta = attachments.map(a => ({
      url: a.url,
      name: a.name,
      mime: a.mime || '',
      size: a.size || 0,
      kind: a.type === 'image' ? 'image' : a.type === 'video' ? 'video' : 'document',
      size_bytes: a.size || 0,
    }));
    const displayText = text || (attachments.length ? `[${attachments.map(a => a.name).join(', ')}]` : '');

    logInteraction('general', 'chat', { text: displayText.slice(0, 120) });

    if (isNew) {
      // Instant working title from the first message; the server writes the
      // smart title during the first reply, so sending never waits on it.
      const title = displayText.length > 40 ? `${displayText.slice(0, 40)}…` : displayText;

      // Server-side creation: owner_email + ownership_state are derived from
      // the authenticated session inside createConversation — never set here.
      const createRes = await base44.functions.invoke('createConversation', { title: title || 'New conversation' });
      const createdConvo = createRes?.data || createRes || {};
      convoId = createdConvo.id;
      activeIdRef.current = convoId;
      setActiveId(convoId);
      setSearchParams({ c: convoId }, { replace: true });
    }

    // Optimistic user message
    const optimistic = { id: 'tmp-' + Date.now(), role: 'user', content: displayText, conversation_id: convoId, file_urls: fileUrls, attachments: attachmentMeta, fresh: true };
    setMessages(prev => [...prev, optimistic]);
    const sendToken = Date.now() + Math.random();
    sendTokenRef.current = sendToken;
    const stopped = () => sendTokenRef.current !== sendToken;
    isSendingRef.current = true;
    setIsSending(true);
    setSendingConvoId(convoId);
    pin();

    try {
      // Single request: the server saves the turn, so an automatic client
      // retry could generate a duplicate reply. The user retries manually.
      const result = await base44.functions.invoke('chatWithLumina', { 
            conversation_id: convoId, 
            message: displayText, 
            file_urls: fileUrls,
            attachments: attachmentMeta,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            explicit_context: {
              document_ids: selectedContext.documents.map(d => d.id),
              conversation_ids: selectedContext.conversations.map(c => c.id)
            }
          });

      if (!result?.data?.content) {
        throw new Error('Empty response from LBC AI');
      }

      const content = result.data.content;

      // Insert the full reply once, only into the thread it belongs to. If the
      // user switched threads, the server copy appears when they return.
      if (stopped()) { loadConversations(); return; }
      if (activeIdRef.current === convoId) {
        const now = Date.now();
        const extra = (result.data.images || []).map((img, i) => ({ id: `assistant-img-${now}-${i}`, role: 'assistant', content: img, conversation_id: convoId, fresh: true }));
        const assistantMsg = { id: 'assistant-' + now, role: 'assistant', content, conversation_id: convoId, fresh: true, humor: shouldLaugh(content), github_fix: result.data.github_fix || null };
        setMessages(prev => [...prev, ...extra, assistantMsg]);
      }

      // Sync to shared pool if in your context. Non-critical, so it runs in
      // the background and never holds up the next message.
      if (currentContext === 'yours') {
        base44.functions.invoke('syncConversation', {
          conversationId: convoId,
          platformOrigin: 'lbchub.site'
        }).catch(() => {});
      }

      // Reload conversations list only (not messages — backend saves async, don't overwrite optimistic)
      loadConversations();
    } catch (err) {
      if (stopped()) return;
      setMessages(prev => prev.filter(m => m.id !== optimistic.id));
      // If session expired, redirect to login
      if (err?.message?.includes('401') || err?.message?.toLowerCase().includes('auth') || err?.message?.toLowerCase().includes('unauthorized')) {
        setIsAuthenticated(false);
        return;
      }
      // Keep the user's words: put them back in the composer for a manual retry.
      if (text) setInput(prev => prev || text);
      const serverError = err?.response?.data?.error || err?.data?.error || err?.error;
      if (activeIdRef.current === convoId) {
        setMessages(prev => [...prev, {
          id: 'error-' + Date.now(),
          role: 'assistant',
          fresh: true,
          content: serverError || 'The Reply Did Not Arrive. Your Message Is Back In The Box Below, So You Can Send It Again.'
        }]);
      }
    } finally {
      if (!stopped()) {
        sendTokenRef.current = null;
        isSendingRef.current = false;
        setIsSending(false);
        setSendingConvoId(null);
      }
    }
  };


  // Chat code-push approval: sends the exact server-prepared, hash-bound
  // payload to the existing governed githubRelease (fresh branch + PR,
  // never base, never auto-merge). Cancel just discards it locally; the
  // single-use token expires on its own.
  const [fixBusy, setFixBusy] = useState(null);
  const approveFix = async (m) => {
    if (!m.github_fix || fixBusy) return;
    setFixBusy(m.id);
    try {
      const { diffs, ...payload } = m.github_fix;
      const res = await base44.functions.invoke('githubRelease', payload);
      const pr = res?.data?.pull_request;
      const note = pr
        ? `Pull request #${pr.number} opened from branch ${pr.branch}: ${pr.url} — review and merge it in GitHub when ready. Nothing was pushed to the base branch.`
        : 'GitHub did not return a pull request. Nothing was merged; check GitHub before retrying.';
      setMessages(prev => prev.map(x => x.id === m.id ? { ...x, github_fix: null, content: x.content + '\n\n' + note } : x));
    } catch (e) {
      const err = e?.response?.data?.error || e?.data?.error || e?.message || 'Release failed';
      setMessages(prev => prev.map(x => x.id === m.id ? { ...x, github_fix: null, content: x.content + `\n\nApproval failed: ${err} Nothing was pushed or merged. Ask me to prepare the fix again.` } : x));
    } finally { setFixBusy(null); }
  };
  const cancelFix = (m) => setMessages(prev => prev.map(x => x.id === m.id
    ? { ...x, github_fix: null, content: x.content + '\n\nCancelled — nothing was pushed.' } : x));

  const callTurns = useCallTurns({
    active: voiceMode, messages, isSending, isSendingRef, listening, lastSpokenIdRef, speakReply,
    submit: handleSubmit,
    restartMic: () => restartMicRef.current?.(),
  });

  // The mic level shows the caller starting to talk over her, before any word
  // is recognized: she stops at once, and what they say is their turn.
  useVoiceOnset({
    active: voiceMode,
    speaking,
    onOnset: () => {
      composerRef.current?.callerStarted();
      stopSpeaking();
    },
  });

  const { exportThread } = useExportPDF();
  const activeTitle = activeId ? (conversations.find(c => c.id === activeId)?.title || 'Conversation') : 'New Chat';

  const handleExportClick = () => {
    setExportOpen(true);
  };

  // Returns the saved file (name + a link to open it) so the Export dialog can confirm it.
  const handleExport = () => exportThread(activeTitle, messages);

  const toggleVoiceMode = () => {
    if (voiceMode) {
      stopSpeaking();
      composerRef.current?.stop();
      callTurns.reset();
      voiceModeRef.current = false;
      mutedRef.current = false;
      setMuted(false);
      setVoiceMode(false);
      setListening(false);
    } else {
      unlockSpeech(); // unlock speech synthesis on this direct user gesture
      // Only replies that arrive during the call are spoken.
      lastSpokenIdRef.current = [...messages].reverse().find(m => m.role === 'assistant')?.id ?? null;
      setCallReply('');
      mutedRef.current = false;
      setMuted(false);
      voiceModeRef.current = true;
      setVoiceMode(true);
      // Start mic immediately — it will stay on for the whole call
      setTimeout(() => {
        if (startMicRef.current) startMicRef.current();
      }, 100);
    }
  };

  // Mute closes the microphone and keeps it closed; unmute opens it again.
  const toggleMute = () => {
    if (!voiceMode) return;
    if (mutedRef.current) {
      mutedRef.current = false;
      setMuted(false);
      startMicRef.current?.();
    } else {
      mutedRef.current = true;
      setMuted(true);
      composerRef.current?.stop();
    }
  };

  // Mic unavailable during a call: a typed turn goes through the same send,
  // and if it fails the words come back into the box.
  const sendTyped = () => {
    if (isSendingRef.current) return;
    setInput('');
    handleSubmit(input);
  };

  const showEmpty = !activeId && messages.length === 0;

  // Auth gate — show sign-in screen for unauthenticated users (common on mobile)
  if (isAuthenticated === false) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen px-6 text-center animate-fade-up">
        <BrandLogo size={56} alt="LBC AI" className="mb-8" />
        <h1 className="font-serif text-3xl tracking-tight mb-3">Welcome To LBC AI</h1>
        <p className="text-sm text-muted-foreground max-w-xs leading-relaxed mb-8">
          Sign in to start a conversation.
        </p>
        <button
          onClick={() => window.location.assign('/SignIn')}
          className="flex items-center gap-2 px-6 py-3 bg-foreground text-background rounded-full text-sm font-medium hover:opacity-90 transition-all"
        >
          Sign in to continue
        </button>
      </div>
    );
  }

  // Still checking auth
  if (isAuthenticated === null) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-screen">
        <div className="w-6 h-6 border-2 border-border border-t-foreground rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
    <ExportDialog
      open={exportOpen}
      onOpenChange={setExportOpen}
      title={activeTitle}
      messages={messages}
      onDownload={handleExport}
    />
    <ImageStudio open={imageOpen} onOpenChange={setImageOpen} />
    <DeepSearchDialog open={deepSearchOpen} onOpenChange={setDeepSearchOpen} />
    <DocumentDialog open={docOpen} onOpenChange={setDocOpen} conversationId={activeId} messages={messages} />
    {voiceMode && (
      <LiveCallOverlay
        speaking={speaking}
        listening={listening}
        isSending={isSending}
        micError={micError}
        muted={muted}
        onToggleMute={toggleMute}
        onRetryMic={() => composerRef.current?.start()}
        transcript={listening ? input : ''}
        reply={isSending ? '' : callReply}
        typed={input}
        onTypedChange={setInput}
        onSendTyped={sendTyped}
        onEnd={toggleVoiceMode}
      />
    )}
    <ChatHistoryDrawer
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      conversations={conversations}
      activeId={activeId}
      onSelect={handleSelect}
      onNew={handleNew}
      isLoading={isLoadingConvos}
      voiceMode={voiceMode}
      speaking={speaking}
      listening={listening}
      onToggleVoice={toggleVoiceMode}
    />
    <ChatContextDrawer
      open={contextOpen}
      onOpenChange={setContextOpen}
      currentContext={currentContext}
      onContextChange={handleContextChange}
      onRecommendation={(r) => logInteraction(r.vertical, r.action_type, { recommendation: r.id })}
    />
    <div className="flex flex-1 min-h-0 overflow-hidden">
      <ChatSidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelect}
        onNew={handleNew}
        isLoading={isLoadingConvos}
      />
      {/* Main chat */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        <ChatHeader
          title={activeTitle}
          hasThread={!!activeId && messages.length > 0}
          voiceMode={voiceMode}
          onHistory={() => setSidebarOpen(true)}
          onNew={handleNew}
          onContext={() => setContextOpen(true)}
          onDeepSearch={() => setDeepSearchOpen(true)}
          onDraft={() => setDocOpen(true)}
          onExport={handleExportClick}
          onVoice={toggleVoiceMode}
          onToTasks={() => !isSending && handleSubmit('Turn this conversation into tasks')}
          onPlugins={() => setPluginsOpen(true)}
          onEmail={() => { setEmailFocus(null); setEmailOpen(true); }}
        />
        <PluginLibrary open={pluginsOpen} onOpenChange={setPluginsOpen} />
        <EmailWorkspace open={emailOpen} onOpenChange={setEmailOpen} focusRunId={emailFocus} />

        {/* Messages */}
        <div className="flex-1 min-h-0 relative">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="h-full overflow-y-auto overscroll-contain scrollbar-minimal pt-14 [scrollbar-gutter:stable] [overflow-anchor:none]"
        >
          {showEmpty ? (
            <ChatEmptyState
              opener={opener}
              hasContext={hasContext}
              onDeepSearch={() => setDeepSearchOpen(true)}
              onImage={() => setImageOpen(true)}
              onPrompt={(text) => !isSending && handleSubmit(text)}
              onHandsFree={toggleVoiceMode}
            />
          ) : (
            <div ref={contentRef} className="max-w-3xl mx-auto px-5 md:px-8 py-9 space-y-8">
              {isLoadingMessages ? (
                <div className="text-center text-sm text-muted-foreground">Loading…</div>
              ) : (
                (currentContext === 'yours' ? messages : sisterMessages).map((m, i) => {
                  const msgs = currentContext === 'yours' ? messages : sisterMessages;
                  return (
                    <div key={m.id}>
                      <MessageBubble
                        message={m}
                        isLatest={i === msgs.length - 1}
                        onOpenEmail={(runId) => { setEmailFocus(runId); setEmailOpen(true); }}
                      />
                      {m.github_fix && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button disabled={fixBusy === m.id} onClick={() => approveFix(m)}
                            className="px-4 py-2 rounded-lg bg-indigo-500 text-white text-sm disabled:opacity-40">
                            {fixBusy === m.id ? 'Opening pull request…' : 'Approve & open pull request'}
                          </button>
                          <button disabled={fixBusy === m.id} onClick={() => cancelFix(m)}
                            className="px-4 py-2 rounded-lg border border-border text-sm disabled:opacity-40">
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {isSending && sendingConvoId === activeId && <div className="min-h-[44px]"><ReplyProgress onStop={voiceMode ? undefined : stopWaiting} /></div>}
            </div>
          )}
        </div>
        <JumpToLatest visible={!showEmpty && !atBottom} hasNew={hasNew} onClick={pin} />
        </div>

        {browserPanel && <BrowserPanel key={browserPanel.key} initialUrl={browserPanel.url} onClose={() => setBrowserPanel(null)} />}

        {/* Composer */}
        <div className="shrink-0 border-t border-border/60 bg-background md:pb-[env(safe-area-inset-bottom)] [overflow-anchor:none]">
          <div className="max-w-3xl mx-auto px-3 md:px-8 py-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <AssistantModePicker />
                <ContextSelector onContextChange={setSelectedContext} />
              </div>
              {selectedContext.documents.length > 0 || selectedContext.conversations.length > 0 ? (
                <span className="text-[10px] text-muted-foreground">
                  {selectedContext.documents.length + selectedContext.conversations.length} context item(s) selected
                </span>
              ) : null}
            </div>
            <Composer
              ref={composerRef}
              value={input}
              onChange={setInput}
              onSubmit={(text, attachments) => {
                if (voiceModeRef.current) callTurns.onVoiceTurn(text);
                else handleSubmit(text, attachments);
              }}
              disabled={isSending}
              voiceMode={voiceMode}
              luminaSpeaking={speaking}
              onListeningChange={setListening}
              onMicErrorChange={setMicError}
              onBargeIn={() => { callTurns.onCallerSpeech(); stopSpeaking(); }}
              getSpoken={getSpoken}
            />
            <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/60 text-center mt-3">
              LBC AI · Reflects · Not Advises
            </p>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}