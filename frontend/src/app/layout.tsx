import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "CDP", description: "Plataforma de dados de clientes" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
