export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 720, margin: "3rem auto", padding: "0 1rem" }}>
      <h1>CAR Aberto</h1>
      <p>Camada leve de dados do Cadastro Ambiental Rural. O site está em construção; a API v1 já responde.</p>
      <ul>
        <li><a href="/api-docs">Documentação da API</a></li>
        <li><a href="/api/v1/manifest">/api/v1/manifest</a></li>
      </ul>
    </main>
  );
}
