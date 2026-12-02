import {
  Mail, CalendarDays, Github, FolderOpen, Table2, FileText, MessageSquare, Users,
  ListChecks, Bug, BookOpen, Box, Database, TrendingUp, PenTool, AtSign, CreditCard, Link2,
} from 'lucide-react';

const ICONS = {
  gmail: Mail,
  googlecalendar: CalendarDays,
  github: Github,
  googledrive: FolderOpen,
  googlesheets: Table2,
  googledocs: FileText,
  notion: BookOpen,
  slack: MessageSquare,
  microsoft_teams: Users,
  outlook: Mail,
  linear: ListChecks,
  jira: Bug,
  dropbox: Box,
  airtable: Database,
  hubspot: Users,
  salesforce: TrendingUp,
  figma_files: PenTool,
  x: AtSign,
  square: CreditCard,
};

export default function serviceIcon(id) {
  return ICONS[id] || Link2;
}