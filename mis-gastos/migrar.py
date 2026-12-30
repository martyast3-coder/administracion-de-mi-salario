"""Copia los datos de marty.db (SQLite) a la base PostgreSQL de DATABASE_URL. Se ejecuta una sola vez."""
import os, sys
from pathlib import Path

if not (os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")):
    sys.exit("Primero define DATABASE_URL con la dirección de Neon.")

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from app import Entry, Record, User, engine

archivo = Path(__file__).parent / "marty.db"
if not archivo.exists():
    sys.exit("No encuentro marty.db")

with Session(create_engine(f"sqlite:///{archivo}")) as origen, Session(engine) as destino:
    if destino.scalar(select(User).limit(1)):
        sys.exit("La base nueva ya tiene un usuario. No se copió nada.")
    for modelo in (User, Entry, Record):
        filas = origen.scalars(select(modelo)).all()
        for f in filas:
            destino.add(modelo(**{c.name: getattr(f, c.name) for c in modelo.__table__.columns}))
        destino.flush()
        print(f"{modelo.__tablename__}: {len(filas)} registros")
    destino.commit()
print("Listo.")
