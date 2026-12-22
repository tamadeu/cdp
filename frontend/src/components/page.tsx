import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { SearchCommand } from "@/components/search-command";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import Link from "next/link";

/** Barra superior e cabeçalho comuns a todas as telas. */
export function Page({ title, description, parent, actions, children }: {
  title: string;
  description?: React.ReactNode;
  parent?: { href: string; title: string };
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="flex-nowrap">
            {parent && (
              <>
                <BreadcrumbItem><BreadcrumbLink asChild><Link href={parent.href}>{parent.title}</Link></BreadcrumbLink></BreadcrumbItem>
                <BreadcrumbSeparator />
              </>
            )}
            <BreadcrumbItem className="min-w-0"><BreadcrumbPage className="truncate">{title}</BreadcrumbPage></BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <SearchCommand />
      </header>
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 content-start gap-6 p-4 md:p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
            {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions}
        </div>
        {children}
      </div>
    </>
  );
}
