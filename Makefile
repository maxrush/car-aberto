PY ?= .venv/Scripts/python
UF ?= df

install:
	$(PY) -m pip install -e "./etl[test]"

wfs:
	$(PY) -m car_etl.wfs_collect --uf $(UF)

geom:
	$(PY) -m car_etl.geom_to_geoparquet --uf $(UF)

test:
	$(PY) -m pytest etl/tests
