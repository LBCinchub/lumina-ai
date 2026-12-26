import React, { useState } from 'react';
import TypewriterMarkdown from '@/components/chat/TypewriterMarkdown';
import LbcAvatar from '@/components/brand/LbcAvatar';
import CopyResponse from '@/components/chat/CopyResponse';
import markdownComponents from '@/components/chat/markdownComponents';
import { Download, RefreshCw, Volume2, Square } from 'lucide-react';
import { speakLbcVoice, unlockLbcVoice } from '@/lib/lbcVoice';
import { speechText } from '@/hooks/useSpeechOutput';
import { cn } from '@/lib/utils';
import ChatTaskCard from '@/components/chat/ChatTaskCard';
import VideoJobCard from '@/components/chat/VideoJobCard';
import MessageAttachments from '@/components/chat/MessageAttachments';
import ConnectServiceCta from '@/components/chat/ConnectServiceCta';
import EmailDraftCard from '@/components/chat/EmailDraftCard';
import { parseEmailMarker } from '@/lib/emailWorkspace';

// Mirrors the server marker: the connect card is appended as
// "__CONNECT__<serviceId>__" at the end of the reply.
function parseConnectMarker(content) {
  if (typeof content !== 'string') return null;
  const match = content.match(/\n*__CONNECT__([a-z0-9_]+)__\s*$/i);
  if (!match) return null;
  return { serviceId: match[1], text: content.slice(0, match.index).trimEnd() };
}

// Mirrors the server marker format: "__AUTOPILOT__<runId>\n<text>".
function parseTaskMarker(content) {
  if (typeof content !== 'string' || !content.startsWith('__AUTOPILOT__')) return null;
  const nl = content.indexOf('\n');
  const runId = content.slice(13, nl === -1 ? undefined : nl).trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(runId) ? { runId, text: nl === -1 ? '' : content.slice(nl + 1) } : null;
}

// Mirrors the server marker format: "__VIDEO__<jobId>\n<text>".
function parseVideoMarker(content) {
  if (typeof content !== 'string' || !content.startsWith('__VIDEO__')) return null;
  const nl = content.indexOf('\n');
  const jobId = content.slice(9, nl === -1 ? undefined : nl).trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(jobId) ? { jobId, text: nl === -1 ? '' : content.slice(nl + 1) } : null;
}

function GeneratedImage({ url, caption }) {
  const [loaded, setLoaded] = useState(false);
  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'image.png';
    a.target = '_blank';
    a.click();
  };
  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden border border-purple-400/25 shadow-[0_0_24px_rgba(19,96,231,0.10)]">
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <div className="flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 text-blue-300 animate-spin" />
              <span className="text-xs text-blue-300/60 font-mono">Rendering…</span>
            </div>
          </div>
        )}
        <img
          src={url}
          alt="Generated"
          onLoad={() => setLoaded(true)}
          className={cn("w-full max-w-lg rounded-2xl object-cover transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
        />
      </div>
      {loaded && (
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] text-muted-foreground/70 font-mono leading-relaxed flex-1 italic">{caption}</p>
          <button
            onClick={handleDownload}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] text-blue-300 border border-blue-400/25 hover:bg-blue-400/10 transition-colors"
          >
            <Download className="w-3 h-3" /> Save
          </button>
        </div>
      )}
    </div>
  );
}

export default function MessageBubble({ message, isLatest, onOpenEmail }) {
  const [listening, setListening] = useState(false); const cancelListen = React.useRef(null);
  const isUser = message.role === 'user';
  // Only the turn on screen animates; older replies keep a still avatar so a
  // long thread costs nothing to scroll.
  const [typing, setTyping] = useState(false);
  const avatarState = !isLatest
    ? 'static'
    : typing
      ? (message.humor ? 'laughing' : 'speaking')
      : 'idle';
  const isImageMessage = !isUser && message.content?.startsWith('__IMAGE__');
  let imageUrl = null, imageCaption = null;
  if (isImageMessage) {
    const parts = message.content.split('__CAPTION__');
    imageUrl = parts[0].replace('__IMAGE__', '').trim();
    imageCaption = parts[1]?.trim() || '';
  }

  const fileUrls = (message.attachments?.length ? [] : message.file_urls || []); // attachments render once

  if (isUser) {
    return (
      <div className={cn("flex justify-end", message.fresh && "animate-fade-up motion-reduce:animate-none")}>
        <div className="max-w-[85%] md:max-w-[75%] space-y-2">
          <MessageAttachments attachments={message.attachments || []} />
          {fileUrls.map((url, i) => {
            const isImage = /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url);
            const isVideo = /\.(mp4|webm|mov|avi)(\?|$)/i.test(url);
            if (isImage) return <img key={i} src={url} alt="attachment" className="rounded-xl max-h-60 object-cover" />;
            if (isVideo) return <video key={i} src={url} controls className="rounded-xl max-h-60 w-full" />;
            return (
              <a key={i} href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 bg-accent text-accent-foreground rounded-xl px-3 py-2 text-sm hover:opacity-80">
                📎 {url.split('/').pop()}
              </a>
            );
          })}
          {message.content && (
            <div className="rounded-2xl rounded-tr-sm px-4 py-2.5 bg-gradient-to-br from-blue-400 to-purple-400">
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-zinc-950 font-medium">{message.content}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isError = String(message.id).startsWith('error-');
  const video = parseVideoMarker(message.content);
  const task = parseTaskMarker(message.content) || video;
  const connect = parseConnectMarker(message.content);
  const email = parseEmailMarker(message.content);
  const bodyText = connect ? connect.text : email ? email.text : task ? task.text : message.content || '';
  return (
    <div className={cn("flex gap-3 md:gap-4", message.fresh && "animate-fade-up motion-reduce:animate-none", isLatest && "mb-2")}>
      <div className="shrink-0 mt-0.5">
        <LbcAvatar state={avatarState} size={28} label="LBC AI" />
      </div>
      <div className="flex-1 min-w-0">
        <div className={cn(
          "prose-lumina text-[15px] leading-7 text-foreground/90 max-w-[68ch] break-words [overflow-wrap:anywhere]",
          isError && "text-destructive"
        )}>
          {isImageMessage
            ? <GeneratedImage url={imageUrl} caption={imageCaption} />
            : <TypewriterMarkdown
                id={message.id}
                text={bodyText}
                animate={!!message.fresh && !isError}
                components={markdownComponents}
                onTypingChange={setTyping}
              />
          }
        </div>
        {task && !video && <ChatTaskCard runId={task.runId} />}
        {video && <VideoJobCard jobId={video.jobId} />}
        {connect && <ConnectServiceCta serviceId={connect.serviceId} conversationId={message.conversation_id} />}
        {email && <EmailDraftCard runId={email.runId} onOpen={onOpenEmail} />}
        {!isImageMessage && !isError && message.content && (
          <div className="flex items-center gap-1">
            <CopyResponse text={bodyText} />
            <button type="button" aria-label={listening ? 'Stop listening' : 'Listen to this message'}
              className="min-w-11 min-h-11 inline-flex items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent"
              onClick={() => { if (listening) { cancelListen.current?.(); setListening(false); return; } unlockLbcVoice(); setListening(true); cancelListen.current = speakLbcVoice(speechText(bodyText), { onDone: () => setListening(false) }); }}>
              {listening ? <Square className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />} {listening ? 'Stop' : 'Listen'}
            </button>
          </div>)}
      </div>
    </div>
  );
}