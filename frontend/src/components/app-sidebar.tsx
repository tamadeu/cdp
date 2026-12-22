"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ChevronsUpDownIcon, GitMergeIcon, LayoutDashboardIcon, LogOutIcon, MonitorIcon, MoonIcon, PlugIcon,
  SlidersHorizontalIcon, SunIcon, UsersIcon,
} from "lucide-react";
import { logout } from "@/app/actions";
import { Logo } from "@/components/logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { initials } from "@/lib/format";

const GROUPS = [
  { title: "Dados", items: [
    { href: "/", title: "Visão geral", icon: LayoutDashboardIcon },
    { href: "/customers", title: "Clientes", icon: UsersIcon },
    { href: "/reviews", title: "Revisões", icon: GitMergeIcon },
  ] },
  { title: "Configuração", items: [
    { href: "/sources", title: "Fontes", icon: PlugIcon },
    { href: "/rules", title: "Regras", icon: SlidersHorizontalIcon },
  ] },
];

export function AppSidebar({ company, openReviews }: { company: string; openReviews: number }) {
  const path = usePathname();
  const { theme, setTheme } = useTheme();
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-10 items-center gap-2.5 px-1.5 text-sidebar-primary">
          <Logo className="size-6 shrink-0" />
          <span className="text-lg font-semibold tracking-tight group-data-[collapsible=icon]:hidden">CDP</span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {GROUPS.map((group) => (
          <SidebarGroup key={group.title}>
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <Link href={item.href} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                          <item.icon /><span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                      {item.href === "/reviews" && openReviews > 0 && (
                        <SidebarMenuBadge aria-label={`${openReviews} pendentes`}>{openReviews > 99 ? "99+" : openReviews}</SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg">
                  <Avatar className="size-8 rounded-md">
                    <AvatarFallback className="rounded-md bg-sidebar-primary text-xs font-medium text-sidebar-primary-foreground">{initials(company)}</AvatarFallback>
                  </Avatar>
                  <span className="truncate font-medium">{company}</span>
                  <ChevronsUpDownIcon className="ml-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-52">
                <DropdownMenuLabel>Aparência</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                  <DropdownMenuRadioItem value="light"><SunIcon />Claro</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark"><MoonIcon />Escuro</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system"><MonitorIcon />Igual ao sistema</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => logout()}><LogOutIcon />Sair</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
