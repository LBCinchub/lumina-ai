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
import { useCall } from '@/components/call/CallProvider';
import ExportDialog from '@/components/chat/ExportDialog';
import ImageStudio from '@/components/twin/ImageStudio';
import PluginLibrary from '@/components/plugins/PluginLibrary';
import EmailWorkspace from '@/components/email/EmailWorkspace';
import { useTwinLearning } from '@/components/twin/useTwinLearning';
import { takeConnectReturn } from '@/lib/connectorHandoff';
import { shouldLaugh } from '@/lib/avatarMood';
import BrowserPanel from '@/components/chat/BrowserPanel';
import { parseBrowserIntent, parseSearchIntent } from '@/lib/webBrowser';
import { refersToPhoto } from '@/lib/chatComposer';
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
  const call = useCall();
  const voiceMode = !!call?.active;
  const listening = !!call?.listening;
  const muted = !!call?.muted;
  const [micError, setMicError] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const voiceModeRef = useRef(false);
  const composerRef = useRef(null);
  // Last inline photo sent in this conversation (bytes are never stored
  // server-side), resent when a follow-up clearly refers to it.
  const lastInlineRef = useRef(null); // { convoId, images }
  const { stop: stopSpeaking, speaking: localSpeaking, getSpoken } = useSpeechOutput();
  const speaking = !!call?.speaking || localSpeaking;
  const [imageOpen, setImageOpen] = useState(false);
  const [deepSearchOpen, setDeepSearchOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [browserPanel, setBrowserPanel] = useState(null); // {url, key}
  // Live search defaults ON (agreed always-on contract: server searches unless
  // explicitly false). A saved off choice persists across New Chat and reload
  // and is never wiped; toggling off still sends explicit live_search: false.
  const [liveSearch, setLiveSearch] = useState(() => {
    try { return localStorage.getItem('lbc-live-search') !== 'false'; } catch { return true; }
  });
  useEffect(() => {
    try { localStorage.setItem('lbc-live-search', String(liveSearch)); } catch {}
  }, [liveSearch]);
  const { logInteraction } = useTwinLearning();



  const loadConversations = useCallback(async () => {
    setIsLoadingConvos(true);
    try { const data = await base44.entities.Conversation.list('-last_message_at', 50); setConversations(data); return data; }
    catch { return []; } finally { setIsLoadingConvos(false); }
  }, []);

  const loadMessages = useCallback(async (convoId) => {
    if (!convoId) {
      setMessages([]);
      return;
    }
    setIsLoadingMessages(true);
    let data;
    try { data = await base44.entities.Message.filter({ conversation_id: convoId }, 'created_date', 200); }
    catch { if (activeIdRef.current === convoId) { setMessages([{ id:'error-load-'+Date.now(), role:'assistant', content:'Could not load this conversation. Check your connection and reopen it.' }]); setIsLoadingMessages(false); } return; }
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
    for (const rows of byMessage.values()) for (const a of rows) {
      const raw=a.url||a.file_uri||'';
      if (raw && raw!=='inline-photo' && !/^https:\/\//i.test(raw)) { try{ const signed=await base44.integrations.Core.CreateFileSignedUrl({file_uri:raw}); a.url=signed?.signed_url||''; }catch{ a.url=''; } }
      else a.url=raw;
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


  const handleSelect = (id) => {
    call?.rebind(id);
    setSearchParams({ c: id });
    setSidebarOpen(false);
  };

  const handleNew = () => {
    // Synchronous full reset — must clear even when URL has no ?c= (local-only
    // messages), where setSearchParams({}) alone is a no-op.
    sendTokenRef.current = null; isSendingRef.current = false;
    setIsSending(false); setSendingConvoId(null);
    activeIdRef.current = null; setActiveId(null);
    setMessages([]); setSisterMessages([]); setCurrentContext('yours');
    setInput(''); try { sessionStorage.removeItem('lbc-draft:new'); } catch {}
    setLiveSearch(false);
    setBrowserPanel(null); lastInlineRef.current = null; composerRef.current?.clearAttachments?.(); setSelectedContext({ documents: [], conversations: [] });
    setIsLoadingMessages(false); call?.rebind(null);
    setSearchParams({}, { replace: true });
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
    // Return false when the send did not happen so the Composer restores
    // the attachments instead of losing the photo.
    if (!text && !attachments.length) return false;
    if (isSendingRef.current) return false;

    if (speaking) stopSpeaking();

    // GitHub intent answered from the user's connected account — never a
    // Google search, never "I can't". Fix requests get the governed
    // branch+PR path explained; writes need explicit approval.
    const explicitGh = !attachments.length ? parseGitHubIntent(text) : null;
    const searchIntent = !attachments.length && !(explicitGh && explicitGh.action === 'fix') && parseSearchIntent(text);
    const browserIntent = !searchIntent && !attachments.length && parseBrowserIntent(text);
    const ghIntent = !searchIntent && !browserIntent && !attachments.length && explicitGh;
    if (ghIntent && ghIntent.action !== 'open') {
      const now = Date.now();
      setMessages(prev => [...prev,
        { id: 'tmp-' + now, role: 'user', content: text, conversation_id: activeIdRef.current, fresh: true },
        { id: 'assistant-' + now, role: 'assistant', fresh: true, conversation_id: activeIdRef.current, content: 'Checking your GitHub…' },
      ]);
      pin();
      const data = ghIntent.action === 'connect'
        ? { connected: false, state: 'missing' }
        : await invokeGitHubOverview((n, p) => base44.functions.invoke(n, p));
      const reply = formatGitHubSummary(data) + (ghIntent.action === 'fix' && data.connected
        ? ' Tell me the exact fix and repo — I will prepare a branch + pull request for your approval, and nothing merges without you.' : '');
      setMessages(prev => prev.map(m => m.id === 'assistant-' + now ? { ...m, content: reply } : m));
      pin();
      return true;
    }

    if (searchIntent) setBrowserPanel({ url: searchIntent.url, key: Date.now() });

    // Browser intent opens the embedded browser panel right in chat —
    // the agent has a browser and never says it can't open one.
    if (browserIntent) {
      const now = Date.now();
      setBrowserPanel({ url: browserIntent.url, key: now });
      setMessages(prev => [...prev,
        { id: 'tmp-' + now, role: 'user', content: text, conversation_id: activeIdRef.current, fresh: true },
        { id: 'assistant-' + now, role: 'assistant', fresh: true, conversation_id: activeIdRef.current,
          content: `Browser open — ${browserIntent.url} is loading in the panel below. Tell me a site or a search and I'll open it here.` },
      ]);
      pin();
      if (/\b(read|heading|first sentence|compare|summar)/i.test(text)) {
        const urls = (browserIntent.urls || [browserIntent.url]).slice(0, 2);
        Promise.all(urls.map(u => base44.functions.invoke('browserRead', { url: u }).then(r => r?.data || r).catch(() => null)))
          .then(pages => {
            const ok = pages.filter(x => x?.text);
            const reply = ok.length ? ok.map(x => `${x.url}\n${x.text.slice(0, 900)}`).join('\n\n') : 'Browser open, but I could not read that page server-side. Use Read page in the panel or New tab.';
            setMessages(prev => prev.map(m => m.id === 'assistant-' + now ? { ...m, content: reply } : m)); pin();
          });
      }
      return true;
    }

    let convoId = activeIdRef.current || activeId;
    const isNew = !convoId;

    const fileUrls = attachments.map(a => a.url).filter(u => /^https:\/\//.test(u || ''));
    let inlineImages = attachments.filter(a => a.inline && a.dataUrl).map(a => a.dataUrl).slice(0, 3);
    if (!inlineImages.length && !fileUrls.length && refersToPhoto(text)
        && lastInlineRef.current?.convoId && lastInlineRef.current.convoId === (activeIdRef.current || activeId)) {
      inlineImages = lastInlineRef.current.images;
    }
    const attachmentMeta = attachments.map(a => ({
      url: a.url || '', previewUrl: a.previewUrl || '', inline: !!a.inline,
      name: a.name,
      mime: a.mime || '',
      size: a.size || 0,
      kind: a.type === 'image' ? 'image' : a.type === 'video' ? 'video' : 'document',
      size_bytes: a.size || 0,
    }));
    // Server copy never carries base64/preview data — metadata only.
    const serverAttachmentMeta = attachmentMeta.map(({ previewUrl, ...rest }) => rest);
    const displayText = text || (attachments.length ? `[${attachments.map(a => a.name).join(', ')}]` : '');

    logInteraction('general', 'chat', { text: displayText.slice(0, 120) });

    if (isNew) {
      // Instant working title from the first message; the server writes the
      // smart title during the first reply, so sending never waits on it.
      const title = displayText.length > 40 ? `${displayText.slice(0, 40)}…` : displayText;

      // Server-side creation: owner_email + ownership_state are derived from
      // the authenticated session inside createConversation — never set here.
      let createRes;
      try { createRes = await base44.functions.invoke('createConversation', { title: title || 'New conversation' }); }
      catch { if (text) setInput(prev => prev || text); setMessages(prev => [...prev, { id:'error-create-'+Date.now(), role:'assistant', fresh:true, content:'Could not start a new conversation. Your message is back in the box — try again.' }]); return false; }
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

    if (inlineImages.length) lastInlineRef.current = { convoId, images: inlineImages };
    try {
      // Single request: the server saves the turn, so an automatic client
      // retry could generate a duplicate reply. The user retries manually.
      const result = await base44.functions.invoke('chatWithLumina', { 
            conversation_id: convoId, 
            message: displayText, 
            file_urls: fileUrls,
            attachments: serverAttachmentMeta,
            inline_images: inlineImages,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            live_search: liveSearch, // toggle only — search intent must not override an off toggle; server gate auto-searches explicit search/price/weather asks
            explicit_context: {
              document_ids: selectedContext.documents.map(d => d.id),
              conversation_ids: selectedContext.conversations.map(c => c.id)
            }
          });

      if (!result?.data?.content) {
        throw new Error('Empty response from LBC AI');
      }

      let content = result.data.content;
      const ls = result.data.live_search;
      if (ls?.sources?.length && !ls.sources.some(u => content.includes(u))) content += '\n\nSources:\n' + ls.sources.map((u,i)=>`${i+1}. [${u}](${u})`).join('\n');
      else if (searchIntent && ls?.requested && ls.used && !/\]\(<?https?:\/\//.test(content)) content += '\n\nLive search ran but returned no citation links.';
      if (searchIntent && ls?.requested && !ls.used && !ls.degraded && !content.includes('Live search paused')) content += '\n\nLive search was requested but not used for this answer.';

      // Insert the full reply once, only into the thread it belongs to. If the
      // user switched threads, the server copy appears when they return.
      if (stopped()) { loadConversations(); return true; }
      if (activeIdRef.current === convoId) {
        const now = Date.now();
        const extra = (result.data.images || []).map((img, i) => ({ id: `assistant-img-${now}-${i}`, role: 'assistant', content: img, conversation_id: convoId, fresh: true }));
        const assistantMsg = { id: 'assistant-' + now, role: 'assistant', content, conversation_id: convoId, fresh: true, humor: shouldLaugh(content) };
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
      return true;
    } catch (err) {
      if (stopped()) return true;
      setMessages(prev => prev.filter(m => m.id !== optimistic.id));
      // If session expired, redirect to login
      if (err?.message?.includes('401') || err?.message?.toLowerCase().includes('auth') || err?.message?.toLowerCase().includes('unauthorized')) {
        setIsAuthenticated(false);
        return false;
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
      return false;
    } finally {
      if (!stopped()) {
        sendTokenRef.current = null;
        isSendingRef.current = false;
        setIsSending(false);
        setSendingConvoId(null);
      }
    }
  };



  const { exportThread } = useExportPDF();
  const activeTitle = activeId ? (conversations.find(c => c.id === activeId)?.title || 'Conversation') : 'New Chat';

  const handleExportClick = () => {
    setExportOpen(true);
  };

  // Returns the saved file (name + a link to open it) so the Export dialog can confirm it.
  const handleExport = () => exportThread(activeTitle, messages);

  // Call lives in CallProvider (side dock, survives page switches).
  // Header ("End Voice Chat") and VoicePanel ("tap to end") must actually
  // end the call — mic, TTS and watchdog stop via call.endCall().
  const toggleVoiceMode = () => {
    if (call?.active) { stopSpeaking(); call.endCall(); }
    else call?.startCall(activeIdRef.current || activeId);
  };
  const toggleMute = () => call?.toggleMute();
  // Mirror call turns into the visible thread; dedup by id.
  useEffect(() => {
    if (!call) return;
    return call.registerBridge((msg) => {
      if (msg.conversation_id && activeIdRef.current && msg.conversation_id !== activeIdRef.current) return; // server copy loads in its own thread
      if (msg.conversation_id && !activeIdRef.current) { activeIdRef.current = msg.conversation_id; setActiveId(msg.conversation_id); setSearchParams({ c: msg.conversation_id }, { replace: true }); }
      setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Typed-chat replies during a call are spoken by the dock.
  const callSeedRef = useRef(null);
  useEffect(() => {
    if (!call?.active) { callSeedRef.current = null; return; }
    const last = [...messages].reverse().find(m => m.role === 'assistant' && m.fresh);
    if (callSeedRef.current === null) { callSeedRef.current = last?.id || 'none'; return; } // don't speak pre-call reply
    if (last && last.id !== callSeedRef.current) call.speakExternal(last);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, call?.active]);

  const showEmpty = !activeId && messages.length === 0;

  // Auth gate — show sign-in screen for unauthenticated users (common on mobile)
  if (isAuthenticated === false) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-0 flex-1 px-6 text-center animate-fade-up">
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
      <div className="flex-1 flex items-center justify-center min-h-0 flex-1">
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
    <div className="flex w-full flex-1 min-w-0 min-h-0 overflow-hidden">
      <ChatSidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelect}
        onNew={handleNew}
        isLoading={isLoadingConvos}
      />
      {/* Main chat */}
      <div className="flex-1 w-full flex flex-col min-w-0 min-h-0 relative">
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
          className="h-full overflow-y-auto overscroll-contain scrollbar-minimal [scrollbar-gutter:stable] [overflow-anchor:none]"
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
            <div ref={contentRef} className="w-full max-w-[1180px] 2xl:max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-6 md:py-9 space-y-6 md:space-y-8">
              {isLoadingMessages ? (
                <div className="text-center text-sm text-muted-foreground">Loading…</div>
              ) : (
                (currentContext === 'yours' ? messages : sisterMessages).map((m, i) => {
                  const msgs = currentContext === 'yours' ? messages : sisterMessages;
                  return (
                    <MessageBubble
                      key={m.id}
                      message={m}
                      isLatest={i === msgs.length - 1}
                      onOpenEmail={(runId) => { setEmailFocus(runId); setEmailOpen(true); }}
                    />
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
        <div className="relative z-20 shrink-0 border-t border-border/60 bg-background pb-[env(safe-area-inset-bottom)] [overflow-anchor:none]">
          <div className="w-full max-w-[1180px] 2xl:max-w-[1280px] mx-auto px-3 sm:px-6 lg:px-10 py-2 md:py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 md:mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <AssistantModePicker />
                <button type="button" aria-pressed={liveSearch} onClick={() => setLiveSearch(v => !v)}
                  className={`min-h-[36px] px-3 rounded-full border text-xs ${liveSearch ? 'bg-teal-600 text-white border-teal-600' : 'border-border text-muted-foreground'}`}>
                  Live search {liveSearch ? 'on' : 'off'}
                </button>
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
              onSubmit={(text, attachments) => handleSubmit(text, attachments)}
              disabled={isSending}
              voiceMode={voiceMode}
              luminaSpeaking={speaking}
              onMicErrorChange={setMicError}
              onBargeIn={() => stopSpeaking()}
              getSpoken={getSpoken}
            />
            <p className="hidden sm:block text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/60 text-center mt-3">
              LBC AI · Reflects · Not Advises
            </p>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}