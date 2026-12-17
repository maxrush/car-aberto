"""Publica `data/out` num dataset do Hugging Face (S2.6). Quem roda é o Fábio.

Por padrão NÃO envia nada: valida o manifest e mostra o plano (modo seco).
  python -m car_etl.publish_hf                 # plano, sem rede
  python -m car_etl.publish_hf --enviar        # envia (precisa de HF_TOKEN e HF_DATASET_REPO)
  python -m car_etl.publish_hf --verificar     # confere URL pública, Range e CORS (precisa de HF_DATASET_REPO)

Variáveis de ambiente (nunca no Git, nunca impressas):
  HF_TOKEN          token com escrita no dataset
  HF_DATASET_REPO   `usuario/nome-do-dataset`, já criado no site pelo Fábio (o script não cria repositório)

Layout no repositório: `<AAAA-MM>/<pasta>/...` para cada versão, mais `manifest.json` na raiz
apontando para a versão mais recente.
"""
import argparse
import json
import os
from pathlib import Path

import httpx

from . import config
from .manifest import validar

URL_BASE = "https://huggingface.co/datasets/{repo}/resolve/main/{caminho}"


def plano(out: Path) -> dict:
    erros = validar(out)
    if erros:
        raise SystemExit("Manifest inválido, nada a publicar:\n" + "\n".join(erros))
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    versao = manifest["versao"]
    pastas: dict[str, list[dict]] = {}
    for a in manifest["arquivos"]:
        pastas.setdefault(a["caminho"].split("/")[0], []).append(a)
    return {"versao": versao, "pastas": pastas,
            "bytes": sum(a["bytes"] for lst in pastas.values() for a in lst), "manifest": manifest}


def mostrar(p: dict) -> None:
    print(f"versão {p['versao']}: {sum(len(v) for v in p['pastas'].values())} arquivos, {p['bytes'] / 1e9:.2f} GB")
    for pasta, itens in sorted(p["pastas"].items()):
        print(f"  {p['versao']}/{pasta}/  {len(itens)} arquivos, {sum(a['bytes'] for a in itens) / 1e6:.1f} MB")
    print(f"  manifest.json  (em {p['versao']}/ e na raiz)")


def enviar(out: Path, p: dict, repo: str, token: str) -> None:
    try:
        from huggingface_hub import HfApi
    except ImportError:
        raise SystemExit("Instale o cliente: .venv/Scripts/python -m pip install 'huggingface_hub>=0.24'")
    api = HfApi(token=token)
    for pasta in sorted(p["pastas"]):
        print(f"enviando {p['versao']}/{pasta} ...", flush=True)
        api.upload_folder(folder_path=str(out / pasta), path_in_repo=f"{p['versao']}/{pasta}", repo_id=repo,
                          repo_type="dataset", commit_message=f"{p['versao']}: {pasta}")
    for destino in (f"{p['versao']}/manifest.json", "manifest.json"):  # manifest por último
        api.upload_file(path_or_fileobj=str(out / "manifest.json"), path_in_repo=destino, repo_id=repo,
                        repo_type="dataset", commit_message=f"{p['versao']}: manifest")
    print("envio concluído")


def verificar(p: dict, repo: str, cliente: httpx.Client | None = None, origem: str = "https://exemplo.invalid") -> list[str]:
    """Por arquivo de amostra: URL pública responde 206 a `Range: bytes=0-100` e libera CORS. Devolve os problemas."""
    cliente = cliente or httpx.Client(follow_redirects=True, timeout=60, headers={"User-Agent": config.USER_AGENT})
    amostras = [a for itens in p["pastas"].values() for a in itens[:1]]
    problemas = []
    for a in amostras:
        url = URL_BASE.format(repo=repo, caminho=f"{p['versao']}/{a['caminho']}")
        r = cliente.get(url, headers={"Range": "bytes=0-100", "Origin": origem})
        if r.status_code != 206 or len(r.content) != 101:
            problemas.append(f"{a['caminho']}: Range devolveu {r.status_code} com {len(r.content)} bytes (esperado 206 e 101)")
        if r.headers.get("access-control-allow-origin") not in ("*", origem):
            problemas.append(f"{a['caminho']}: sem CORS (access-control-allow-origin ausente)")
    return problemas


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=config.DATA_DIR / "out")
    ap.add_argument("--enviar", action="store_true")
    ap.add_argument("--verificar", action="store_true")
    args = ap.parse_args()
    p = plano(args.out)
    mostrar(p)
    repo = os.environ.get("HF_DATASET_REPO", "")
    if args.enviar:
        if not repo or not os.environ.get("HF_TOKEN"):
            raise SystemExit("Faltam HF_DATASET_REPO e/ou HF_TOKEN no ambiente. Nada foi enviado.")
        enviar(args.out, p, repo, os.environ["HF_TOKEN"])
    elif not args.verificar:
        print("Modo seco: nada foi enviado. Use --enviar para publicar.")
    if args.verificar:
        if not repo:
            raise SystemExit("Falta HF_DATASET_REPO no ambiente.")
        problemas = verificar(p, repo)
        if problemas:
            raise SystemExit("Verificação falhou:\n" + "\n".join(problemas))
        print("Range e CORS ok nas amostras")


if __name__ == "__main__":
    main()
