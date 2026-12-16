"""Configuração comum do ETL. Só URLs públicas e caminhos."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / os.getenv("CAR_DATA_DIR", "data")
WFS_URL = os.getenv("SICAR_WFS_URL", "https://geoserver.car.gov.br/geoserver/sicar/wfs")
USER_AGENT = "car-aberto-etl/0.1"
MAX_PAGE_SIZE = 10_000  # CountDefault do GeoServer do Sicar

UFS = (
    "ac al am ap ba ce df es go ma mg ms mt pa pb pe pi pr rj rn ro rr rs sc se sp to"
).split()

TEMAS_CSV_URL = os.getenv(
    "CAR_TEMAS_CSV_URL",
    "https://ns-fastopsmfs-prod-sp.s3-sp-govcloud.dataprev.gov.br/gcc-bucket-ap1413-dados-abertos-"
    "bucket-dados-abertos-prd-sp/sicar/D.DLK.FRM.000.TEMAS_AMBIENTAIS.CSV",
)
