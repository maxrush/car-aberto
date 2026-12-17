# Privacidade (LGPD)

- Não ingerimos nome, CPF nem CNPJ; o arquivo de proprietários/posseiros nunca é baixado.
- Publicamos apenas dados já públicos, com atribuição à fonte (Sicar/MGI).
- A página pública é `/privacidade` (S4.6). Ela diz o que é publicado (42 campos, nenhum dado pessoal), o limite (o código e o contorno identificam um imóvel, não uma pessoa), o que o site coleta (sem cookies nem análise de uso no código; o mapa aciona OpenFreeMap e Hugging Face pelo navegador) e lista as fontes oficiais.
- Trava automática: `web/tests/dicionario.test.ts` falha se um campo publicado tiver nome de dado pessoal (nome, CPF, CNPJ, proprietário, posseiro, titular, e-mail, telefone, endereço).
- **A confirmar antes de abrir ao público:** o que a hospedagem em produção (Vercel) registra e por quanto tempo, e o canal para pedidos de titulares. Não é parecer jurídico.
