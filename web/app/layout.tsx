export const metadata = { title: "CAR Aberto", description: "Camada leve de dados do Cadastro Ambiental Rural" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
