"use client";

import {
  Activity,
  BadgeCheck,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  Contact,
  FileSignature,
  FileText,
  History,
  KeyRound,
  Home,
  LayoutDashboard,
  LogIn,
  LayoutGrid,
  ListChecks,
  MessageSquareWarning,
  PenLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  TrendingUp,
  GitBranch,
  TriangleAlert,
  Truck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/**
 * Resolucion de iconos por nombre. Se mantiene un mapa explicito en lugar
 * de una importacion dinamica para que el paquete final no arrastre toda
 * la libreria de iconos.
 */
const ICONOS: Record<string, LucideIcon> = {
  Home,
  Contact,
  LayoutGrid,
  LayoutDashboard,
  LogIn,
  Search,
  FileText,
  TriangleAlert,
  GitBranch,
  ListChecks,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  ClipboardCheck,
  TrendingUp,
  Smile,
  Users,
  Truck,
  Wrench,
  UserCog,
  History,
  CalendarCheck,
  KeyRound,
  ClipboardList,
  UserPlus,
  Activity,
  BadgeCheck,
  Wallet,
  FileSignature,
  PenLine,
  Sparkles,
};

export function Icono({ nombre, className }: { nombre: string; className?: string }) {
  const Componente = ICONOS[nombre] ?? FileText;
  return <Componente className={className} />;
}
