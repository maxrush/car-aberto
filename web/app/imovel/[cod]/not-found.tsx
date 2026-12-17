export default function NaoEncontrado() {
  return (
    <>
      <h1>Imóvel não encontrado</h1>
      <div className="erro" role="alert">Imóvel não encontrado nesta versão dos dados.</div>
      <p>O código tem o formato certo, mas não consta na versão atual. Confira os caracteres ou consulte as fontes oficiais.</p>
      <p><a href="/">Voltar à busca</a></p>
    </>
  );
}
