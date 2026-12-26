import React from 'react';
import { FileText, Image as ImageIcon, Music, Video, Paperclip } from 'lucide-react';

const ICONS = {
  image: ImageIcon,
  video: Video,
  audio: Music,
  document: FileText,
  other: Paperclip,
};

function formatSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// Attachment metadata cards shown with a sent message. Metadata only: the file
// itself is opened through the storage link it was uploaded to.
export default function MessageAttachments({ attachments = [] }) {
  if (!attachments.length) return null;
  return (
    <ul className="flex flex-wrap gap-2 justify-end">
      {attachments.map((a, i) => {
        const Icon = ICONS[a.kind] || Paperclip;
        const meta = [a.mime, formatSize(a.size_bytes)].filter(Boolean).join(' · ');
        return (
          <li key={a.id || `${a.name}-${i}`}>
            <a
              href={(a.previewUrl || a.url || a.file_uri) === 'inline-photo' ? undefined : (a.previewUrl || a.url || a.file_uri)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 max-w-[240px] rounded-xl border border-border/70 bg-card/70 px-3 py-2 hover:bg-accent/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {(a.kind === 'image' || a.type === 'image' || /\.(png|jpe?g|gif|webp)$/i.test(a.name||'')) && (a.previewUrl || a.url || a.file_uri) && (a.previewUrl || a.url || a.file_uri) !== 'inline-photo' ? <img src={a.previewUrl || a.url || a.file_uri} alt={a.name || 'photo'} className="w-12 h-12 rounded object-cover shrink-0" /> : <Icon className="w-4 h-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />}
              <span className="min-w-0">
                <span className="block text-[12.5px] truncate text-foreground/90">{a.name || 'Attachment'}</span>
                {(a.url||a.file_uri)==='inline-photo' && <span className="block text-[10.5px] text-muted-foreground truncate">photo sent · preview not stored</span>}
              {meta && <span className="block text-[10.5px] text-muted-foreground truncate">{meta}</span>}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}