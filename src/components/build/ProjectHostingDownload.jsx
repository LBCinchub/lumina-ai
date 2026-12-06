import React, { useState } from 'react';
import JSZip from 'jszip';
import { Download } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';

const DOCKERFILE = 'FROM nginx:stable-alpine\nCOPY index.html /usr/share/nginx/html/index.html\n';
const README = `# Self-host this project

This is a static website. Upload index.html to the web root of any static host, or open it locally to review it.

Docker option (run from this folder):

    docker build -t lbc-project .
    docker run --rm -p 127.0.0.1:8080:80 lbc-project

Then open http://localhost:8080. For public hosting, serve it on a separate site from your admin or production apps and enable HTTPS on your host.

Review the generated HTML and scripts before publishing. Older or manually edited projects may reference external files, which are not bundled. This package contains the website, not its editing workspace, chat history, accounts, or backend services.
`;

export default function ProjectHostingDownload({ html, title, disabled }) {
  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    setDownloading(true);
    try {
      const zip = new JSZip();
      zip.file('index.html', html);
      zip.file('Dockerfile', DOCKERFILE);
      zip.file('README.md', README);
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const slug = (title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      link.href = url;
      link.download = `${slug || 'lbc-project'}-self-host.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast({ title: 'Could not package the project. Try again.', variant: 'destructive' });
    } finally {
      setDownloading(false);
    }
  };
  return <button type="button" onClick={download} disabled={!html || disabled || downloading}
    title="Download self-hosting package" aria-label="Download self-hosting package" aria-busy={downloading}
    className="p-1.5 rounded-md hover:bg-accent/40 text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed">
    <Download className="w-3.5 h-3.5" />
  </button>;
}