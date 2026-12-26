import {
  ArrowLeftRight, Banknote, Bug, CircleHelp, Cookie, CornerUpRight, Database, DatabaseZap, FileCode, FileKey, FileWarning,
  Fingerprint, FolderOpen, Gauge, Globe, IdCard, KeyRound, KeySquare, Library, LockKeyhole, MessageSquareWarning, MonitorCog,
  Network, Radar, ScrollText, Server, ServerCrash, Settings2, ShieldAlert, ShieldOff, Smartphone, Terminal, UserCog, Workflow,
  type LucideIcon,
} from 'lucide-react';
import { getScenario } from '@/lib/scenarios';
import { cn } from '@/lib/ui';

const BY_CODE: Record<string, LucideIcon> = {
  'SCN-002': FolderOpen,
  'SCN-003': FileWarning,
  'SCN-004': Cookie,
  'SCN-005': ShieldOff,
  'SCN-006': Server,
  'SCN-007': Library,
  'SCN-010': DatabaseZap,
  'SCN-014': ScrollText,
  'SCN-015': ArrowLeftRight,
  'SCN-016': Radar,
  'SCN-017': Network,
  'SCN-019': FileCode,
  'SCN-038': Cookie,
  'SCN-050': LockKeyhole,
  'SCN-051': FileKey,
  'SCN-052': KeyRound,
  'SCN-058': CornerUpRight,
  'SCN-064': MonitorCog,
  'SCN-068': Database,
  'SCN-087': Fingerprint,
  'SCN-095': MessageSquareWarning,
  'SCN-102': Globe,
  'SCN-103': ServerCrash,
  'SCN-104': Bug,
};

const BY_CATEGORY: Record<string, LucideIcon> = {
  'Input Handling': Terminal,
  Configuration: Settings2,
  'Server Security': Server,
  Infrastructure: Network,
  'Automated Scanning': Radar,
  OTP: Smartphone,
  'OTP & Password': Smartphone,
  'Forget Password': KeyRound,
  'Sign-In / Sign-Up': KeyRound,
  'Userprofile / Details / IDOR': IdCard,
  Session: Cookie,
  'JWT Attacks': KeySquare,
  'Service Request': ArrowLeftRight,
  'Cryptography / Secret Key': FileKey,
  'Financial Logic': Banknote,
  'Admin Panel': MonitorCog,
  'Application Logic': Workflow,
  'Client-Side': FileCode,
  'Compliance (FATA)': ScrollText,
  'Rate Limiting': Gauge,
  Critical: ShieldAlert,
  'Information Gathering': Fingerprint,
  'Identity Management': UserCog,
  'Error Handling': MessageSquareWarning,
  'Business Logic': Workflow,
};

/** Icon for a scenario: its own if it has one, otherwise its category's. */
export function ScenarioIcon({ code, className }: { code: string; className?: string }) {
  const Icon = BY_CODE[code] ?? BY_CATEGORY[getScenario(code)?.category ?? ''] ?? CircleHelp;
  return <Icon className={cn('h-5 w-5', className)} aria-hidden />;
}
