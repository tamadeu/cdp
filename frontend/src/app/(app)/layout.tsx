import { logout } from "@/app/actions";
import { NavLink } from "@/components/nav-link";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await apiGet<{ name: string }>("/v1/me");
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 px-4 py-2">
          <span className="font-semibold">{me.name}</span>
          <form action={logout} className="ml-auto sm:order-last">
            <Button variant="ghost" size="sm">Sair</Button>
          </form>
          <nav className="flex w-full gap-1 overflow-x-auto sm:w-auto">
            <NavLink href="/">Clientes</NavLink>
            <NavLink href="/sources">Fontes</NavLink>
            <NavLink href="/reviews">Revisões</NavLink>
            <NavLink href="/rules">Regras</NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-6">{children}</main>
    </>
  );
}
