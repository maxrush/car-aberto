import dicionario from "@/data/dicionario.json";
import { FONTES } from "./fontes";

export const metadata = { title: "Privacidade e fontes | CAR Aberto" };

export default function Privacidade() {
  return (
    <>
      <h1>Privacidade e fontes</h1>
      <div className="nota" role="note">
        <strong>Não há nome, CPF nem CNPJ em nenhum dado do CAR Aberto.</strong> O arquivo &ldquo;Proprietário ou Posseiro&rdquo;, que tem CPF/CNPJ, nunca foi baixado.
      </div>
      <p>
        Esta página descreve o que o projeto faz. É uma descrição técnica, não um parecer jurídico: a adequação à LGPD de quem for operar o serviço
        em produção ainda deve ser avaliada por quem responde por ele.
      </p>

      <h2 id="dados">O que é publicado</h2>
      <ul>
        <li>Código do imóvel no CAR, município e UF, área, situação e condição do cadastro, datas de inscrição e de retificação, módulos fiscais, áreas declaradas de vegetação, reserva legal e APP, e um indicador calculado pelo projeto (possível déficit de reserva legal, preliminar).</li>
        <li>Coordenada do imóvel (latitude e longitude, como vêm do CSV) e, em DF, SP e AC, o contorno.</li>
        <li>A lista completa está no <a href="/dicionario">dicionário de dados</a>: {dicionario.length} campos. Nenhum é nome, documento, endereço, telefone ou e-mail. Um teste automático falha se um campo com esse tipo de nome aparecer.</li>
      </ul>

      <h2 id="limite">O que isto não garante</h2>
      <p>
        O código do CAR e o contorno identificam um <strong>imóvel</strong>, não uma pessoa, e já são públicos nas fontes oficiais. Mesmo assim, quem conhece um código
        pode procurar mais informações por outros meios. O CAR Aberto não faz esse cruzamento e não tem busca por pessoa: só por código do imóvel, município, UF e características do imóvel.
      </p>

      <h2 id="coleta">O que o site coleta e a quem envia</h2>
      <ul>
        <li>Sem contas, sem login, sem cookies e sem ferramentas de análise de uso no código do site.</li>
        <li>O <a href="/mapa">mapa</a> faz o navegador de quem o abre buscar dados diretamente em dois serviços de terceiros: o <strong>OpenFreeMap</strong> (mapa de fundo) e o <strong>Hugging Face</strong> (tiles do CAR). Nessas chamadas, o endereço IP do visitante chega a esses serviços, como em qualquer página da web.</li>
        <li>As demais páginas e a API leem os arquivos de dados no Hugging Face a partir do servidor do site.</li>
        <li>O site fica hospedado na <strong>Vercel</strong> (plano Hobby), que mantém apenas os registros técnicos padrão de requisição HTTP da plataforma. O CAR Aberto não acrescenta outros registros de acesso.</li>
        <li>Solicitações sobre dados (correção, dúvida ou pedido de remoção): <a href="mailto:fabio@studiorush.com.br">fabio@studiorush.com.br</a>. Quando o código for aberto, também pelas Issues do repositório no GitHub.</li>
      </ul>

      <h2 id="fontes">Fontes oficiais</h2>
      <table className="ficha">
        <tbody>
          {FONTES.map((f) => (
            <tr key={f.nome}>
              <th scope="row">{f.nome}</th>
              <td>{f.detalhe}{f.url ? <> <a href={f.url} rel="noopener noreferrer">{f.url}</a></> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        A versão dos dados, a data de cada carga e os arquivos aparecem em <a href="/api/v1/manifest">/api/v1/manifest</a>. O código do projeto tem licença AGPL-3.0.
        Os dados mantêm a atribuição à fonte (Sicar/MGI, CC-BY).
      </p>
    </>
  );
}
