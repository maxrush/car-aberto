import "./globals.css";

export const metadata = { title: "CAR Aberto", description: "Camada leve de dados do Cadastro Ambiental Rural" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="topo">
          <div>
            <a className="marca" href="/">CAR Aberto</a>
            <nav>
              <a href="/">Busca por código</a>
              <a href="/mapa">Mapa</a>
              <a href="/explorar">Explorar e baixar</a>
              <a href="/mudancas">Mudanças</a>
              <a href="/economia">Economia</a>
              <a href="/dicionario">Dicionário</a>
              <a href="/api-docs">API</a>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="rodape">
          Dados públicos do Sicar/MGI (CSV &ldquo;Temas Ambientais&rdquo; e WFS), licença CC-BY. Não há nome, CPF nem CNPJ.
          Protótipo do Desafio 3 do InovaCAR; não substitui consulta oficial nem análise ambiental. <a href="/privacidade">Privacidade e fontes</a>.
        </footer>
      </body>
    </html>
  );
}
