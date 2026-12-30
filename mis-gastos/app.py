import calendar, os, secrets, uuid
from datetime import date
from pathlib import Path
from typing import Optional
from flask import Flask, abort, jsonify, redirect, request, session
from sqlalchemy import JSON, BigInteger, ForeignKey, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).parent
# En Vercel se usa PostgreSQL (DATABASE_URL); en local, SQLite
ON_VERCEL = bool(os.getenv("VERCEL"))
db_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
if not db_url:
    if ON_VERCEL:
        raise RuntimeError("Falta la variable DATABASE_URL en Vercel")
    db_url = f"sqlite:///{ROOT / 'marty.db'}"
for prefix in ("postgresql://", "postgres://"):
    if db_url.startswith(prefix):
        db_url = "postgresql+psycopg://" + db_url[len(prefix):]
engine = create_engine(db_url, pool_pre_ping=True)
CATS = ["Supermercado", "Comidas fuera", "Ropa", "Educación", "Ocio", "Parqueo", "Falla del carro",
        "Combustible", "Tarjeta de crédito", "Préstamos", "Imprevistos", "Barbería", "Lavada del carro", "Otros"]
new_id = lambda: uuid.uuid4().hex

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    username: Mapped[str] = mapped_column(unique=True)
    password: Mapped[str]

class Entry(Base):  # ingresos y gastos
    __tablename__ = "entries"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str]  # income | tx
    year: Mapped[int]
    month: Mapped[int]
    half: Mapped[str]
    date: Mapped[date]
    description: Mapped[str]
    cents: Mapped[int] = mapped_column(BigInteger)  # montos exactos
    type: Mapped[str]
    category: Mapped[Optional[str]]
    status: Mapped[Optional[str]]
    notes: Mapped[Optional[str]]

class Record(Base):  # deudas, ahorro, Liam, negocio
    __tablename__ = "records"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    module: Mapped[str]
    data: Mapped[dict] = mapped_column(JSON)

Base.metadata.create_all(engine)

# En Vercel no se pueden crear archivos: la clave viene de la variable SECRET_KEY
secret = os.getenv("SECRET_KEY")
if not secret:
    if ON_VERCEL:
        raise RuntimeError("Falta la variable SECRET_KEY en Vercel")
    key_file = ROOT / ".secret_key"
    if not key_file.exists():
        key_file.write_text(secrets.token_hex(32))
    secret = key_file.read_text()

app = Flask(__name__, static_folder="public", static_url_path="")
app.secret_key = secret
app.config.update(SESSION_COOKIE_SAMESITE="Strict", SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SECURE=ON_VERCEL)

def fail(message, status=400):
    response = jsonify(error=message)
    response.status_code = status
    abort(response)

def uid():
    return session.get("uid") or fail("Inicia sesión", 401)

@app.get("/")
def home():
    if (ROOT / "public" / "index.html").exists():
        return app.send_static_file("index.html")
    return redirect("/index.html")  # en Vercel lo sirve el CDN

@app.get("/api/status")
def status():
    with Session(engine) as db:
        return jsonify(setup=db.scalar(select(User).limit(1)) is None)

@app.post("/api/login")
def login():
    body = request.get_json()
    name, password = str(body.get("username", "")).strip(), str(body.get("password", ""))
    if not name or len(password) < 8:
        fail("Usuario requerido y clave de 8 caracteres o más")
    with Session(engine) as db:
        if db.scalar(select(User).limit(1)) is None:
            user = User(username=name, password=generate_password_hash(password, method="pbkdf2:sha256"))
            db.add(user)
            db.commit()
        else:
            user = db.scalar(select(User).where(User.username == name))
            if not user or not check_password_hash(user.password, password):
                fail("Usuario o clave incorrectos", 401)
        session["uid"] = user.id
    return jsonify(ok=True)

@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)

def as_dict(e):
    return dict(id=e.id, half=e.half, date=e.date.isoformat(), description=e.description,
                amount=e.cents / 100, type=e.type, status=e.status, notes=e.notes,
                categoryId=e.category, category={"name": e.category})

@app.get("/api/month")
def month():
    query = select(Entry).where(Entry.user_id == uid(), Entry.year == request.args.get("year", type=int),
                                Entry.month == request.args.get("month", type=int))
    if request.args.get("half"):
        query = query.where(Entry.half == request.args["half"])
    with Session(engine) as db:
        rows = db.scalars(query.order_by(Entry.date)).all()
        return jsonify(categories=[{"id": c, "name": c} for c in CATS],
                       incomes=[as_dict(e) for e in rows if e.kind == "income"],
                       transactions=[as_dict(e) for e in rows if e.kind == "tx"])

def values(kind):
    b = request.get_json()
    try:
        year, mon, amount = int(b["year"]), int(b["month"]), float(b["amount"])
        day = date.fromisoformat(b["date"])
        text = str(b["description"]).strip()
        assert 2000 < year < 2100 and 1 <= mon <= 12 and b["half"] in ("Q15", "Q30")
        assert 0 < amount < 1e11 and text
        if kind == "tx":
            assert b["categoryId"] in CATS and b["type"] in ("FIJO", "VARIABLE")
            assert b["status"] in ("PENDIENTE", "PAGADO", "ATRASADO")
        else:
            assert b["type"] in ("SALARIO", "ADICIONAL")
    except (KeyError, ValueError, TypeError, AssertionError):
        fail("Datos inválidos")
    return dict(year=year, month=mon, half=b["half"], date=day, description=text,
                cents=round(amount * 100), type=b["type"], category=b.get("categoryId"),
                status=b.get("status"), notes=b.get("notes") or None)

KINDS = {"incomes": "income", "transactions": "tx"}

@app.post("/api/<path>")
def create(path):
    kind = KINDS.get(path) or fail("No existe", 404)
    with Session(engine) as db:
        db.add(Entry(user_id=uid(), kind=kind, **values(kind)))
        db.commit()
    return jsonify(ok=True)

@app.route("/api/<path>/<entry_id>", methods=["PUT", "DELETE"])
def change(path, entry_id):
    kind = KINDS.get(path) or fail("No existe", 404)
    with Session(engine) as db:
        entry = db.get(Entry, entry_id)
        if not entry or entry.user_id != uid() or entry.kind != kind:
            fail("No existe", 404)
        if request.method == "DELETE":
            db.delete(entry)
        else:
            for key, value in values(kind).items():
                setattr(entry, key, value)
        db.commit()
    return jsonify(ok=True)

# "?" = opcional, "@modulo" = relación, "a|b" = lista
SCHEMA = {
 "deudas": {"nombre":"text","entidad":"text?","monto original":"money","inicio":"date?","vencimiento":"date?","dia de corte":"number?","cuotas":"number?","pagos atrasados":"number?","observaciones":"text?"},
 "abonos": {"deuda":"@deudas","monto":"money","fecha":"date","observaciones":"text?"},
 "metas": {"nombre":"text","objetivo":"money","fecha objetivo":"date?"},
 "ahorros": {"meta":"@metas?","fecha":"date","planificado":"money","realizado":"money"},
 "liam": {"nombre":"text","categoria":"Dormir|Ropa|Alimentación|Baño e higiene|Salud y cuidado|Otras","mes de compra":"month?","precio":"money?","estado":"Pendiente|Comprado","fecha de compra":"date?","notas":"text?"},
 "inversiones": {"cliente":"text","inversion":"money","interes %":"money","fecha":"date?","vencimiento":"date?","estado":"Pendiente|Parcial|Pagado|Atrasado","comentarios":"text?"},
 "cobros": {"inversion":"@inversiones","capital":"money","ganancia":"money","fecha":"date"},
 "ajustes": {"presupuesto Liam":"money","porcentaje de ahorro":"money"},
}

def mine(db, module):
    return db.scalars(select(Record).where(Record.user_id == uid(), Record.module == module)).all()

def clean(db, module, rid=None):
    body, out = request.get_json(), {}
    for name, kind in SCHEMA[module].items():
        value = str(body.get(name, "")).strip()
        if not value:
            if not kind.endswith("?"):
                fail("Falta: " + name)
            out[name] = ""
            continue
        kind = kind.rstrip("?")
        try:
            if kind in ("money", "number"):
                value = round(float(value), 2)
                assert 0 <= value < 1e11
            elif kind == "date":
                date.fromisoformat(value)
            elif kind.startswith("@"):
                assert any(r.id == value for r in mine(db, kind[1:]))
            elif "|" in kind:
                assert value in kind.split("|")
        except (ValueError, AssertionError):
            fail("Dato inválido: " + name)
        out[name] = value
    def paid(module, key, ref, field):
        return sum(r.data[field] for r in mine(db, module) if r.data[key] == ref and r.id != rid)
    if module == "abonos":
        debt = db.get(Record, out["deuda"]).data
        if out["monto"] > debt["monto original"] - paid("abonos", "deuda", out["deuda"], "monto") + 0.001:
            fail("El abono supera el saldo")
    if module == "cobros":
        inv = db.get(Record, out["inversion"]).data
        for field, limit in (("capital", inv["inversion"]), ("ganancia", inv["inversion"] * inv["interes %"] / 100)):
            if out[field] > limit - paid("cobros", "inversion", out["inversion"], field) + 0.01:
                fail("El cobro supera lo pendiente de " + field)
    return out

@app.get("/api/mod")
def modules():
    with Session(engine) as db:
        return jsonify(schema=list(SCHEMA.items()), fields={m: list(f.items()) for m, f in SCHEMA.items()},
                       data={m: [{**r.data, "id": r.id} for r in mine(db, m)] for m in SCHEMA},
                       entries=[{**as_dict(e), "kind": e.kind} for e in
                                db.scalars(select(Entry).where(Entry.user_id == uid()).order_by(Entry.date))])

@app.route("/api/mod/<module>", methods=["POST"])
@app.route("/api/mod/<module>/<rid>", methods=["PUT", "DELETE"])
def save(module, rid=None):
    user = uid()
    if module not in SCHEMA:
        fail("No existe", 404)
    with Session(engine) as db:
        record = db.get(Record, rid) if rid else Record(user_id=user, module=module)
        if not record or record.user_id != user or record.module != module:
            fail("No existe", 404)
        if request.method == "DELETE":
            for child, fields in SCHEMA.items():
                if any(k.startswith("@" + module) for k in fields.values()):
                    if any(rid in r.data.values() for r in mine(db, child)):
                        fail("Primero elimina sus registros en " + child)
            db.delete(record)
        else:
            record.data = clean(db, module, rid)
            db.add(record)
        db.commit()
    return jsonify(ok=True)

@app.post("/api/import")
def import_excel():
    from openpyxl import load_workbook
    user = uid()
    try:
        year, mon = map(int, request.form["mes"].split("-"))
        book = load_workbook(request.files["archivo"], data_only=True)
        main, baby, biz = book.worksheets[:3]
        assert str(main["A4"].value).strip().startswith("Gasto de los 15")
        last = calendar.monthrange(year, mon)[1]
    except Exception:
        fail("No reconozco el archivo o el mes")
    text = lambda v: str(v or "").strip()
    cents = lambda v: round(float(v or 0) * 100)
    states = {"pagado": "PAGADO", "pendiente": "PENDIENTE", "pago atrasado": "ATRASADO"}
    cats = {c.lower(): c for c in CATS}
    done = []
    with Session(engine) as db:
        def empty(module):
            return not mine(db, module)
        def add(module, **data):
            row = {k: "" for k in SCHEMA[module]}
            db.add(Record(user_id=user, module=module, data={**row, **data}))
        has_month = db.scalar(select(Entry).where(Entry.user_id == user, Entry.year == year, Entry.month == mon).limit(1))
        sheets = (("Q15", 15, 8, "E22", "E24"), ("Q30", min(30, last), 33, "E44", "E46"))
        fill_savings = empty("ahorros")
        for half, day, row, salary, extra in sheets:
            when = date(year, mon, day)
            def entry(**kw):
                db.add(Entry(user_id=user, year=year, month=mon, half=half, date=when, **kw))
            if not has_month:
                for cell, kind, label in ((salary, "SALARIO", "Salario"), (extra, "ADICIONAL", "Ingreso extra")):
                    if cents(main[cell].value):
                        entry(kind="income", description=label, cents=cents(main[cell].value), type=kind)
                while row <= main.max_row and text(main[f"A{row}"].value) not in ("Total", ""):
                    name = text(main[f"A{row}"].value)
                    if cents(main[f"C{row}"].value):
                        entry(kind="tx", description=name, cents=cents(main[f"C{row}"].value),
                              type="FIJO" if "fijo" in text(main[f"G{row}"].value).lower() else "VARIABLE",
                              status=states.get(text(main[f"E{row}"].value).lower(), "PENDIENTE"),
                              category=cats.get(name.lower(), "Otros"))
                    row += 1
            if fill_savings:
                rate = float(main["N33" if half == "Q15" else "N34"].value or 0)
                base = float(main[salary].value or 0) + float(main[extra].value or 0)
                add("ahorros", fecha=when.isoformat(), planificado=round(base * rate, 2), realizado=0)
        if not has_month:
            done.append("ingresos y gastos")
        if empty("deudas"):
            for r in range(4, 10):
                name, amount = text(main[f"K{r}"].value), main[f"M{r}"].value
                if name and amount:
                    cut = "".join(c for c in text(main[f"N{r}"].value) if c.isdigit())
                    add("deudas", **{"nombre": name, "monto original": float(amount), "dia de corte": cut})
            done.append("deudas")
        if empty("metas") and main["P55"].value:
            add("metas", nombre="Meta de ahorro", objetivo=float(main["P55"].value))
            done.append("meta")
        if empty("ajustes"):
            add("ajustes", **{"presupuesto Liam": float(baby["C4"].value or 0),
                              "porcentaje de ahorro": float(main["N33"].value or 0.15) * 100})
        if empty("liam"):
            for r in range(7, baby.max_row + 1):
                if text(baby[f"C{r}"].value):
                    price = baby[f"E{r}"].value
                    add("liam", nombre=text(baby[f"C{r}"].value), categoria=text(baby[f"B{r}"].value),
                        precio=float(price) if price else "", notas=text(baby[f"G{r}"].value),
                        estado="Comprado" if text(baby[f"F{r}"].value) == "Comprado" else "Pendiente")
            done.append("lista de Liam")
        if empty("inversiones"):
            for r in range(11, 21):
                if text(biz[f"A{r}"].value):
                    when = biz[f"N{r}"].value
                    add("inversiones", **{"cliente": text(biz[f"A{r}"].value), "inversion": float(biz[f"C{r}"].value or 0),
                        "interes %": float(biz[f"E{r}"].value or 0) * 100,
                        "fecha": when.date().isoformat() if when else "",
                        "estado": "Pagado" if text(biz[f"J{r}"].value).lower() in ("sí", "si") else "Pendiente",
                        "comentarios": text(biz[f"L{r}"].value)})
            done.append("Marty Solutions")
        db.commit()
    return jsonify(imported=done)

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8050)
