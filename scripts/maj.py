"""Récupère des données PUBLIQUES (cours, dividendes, or, actus).
Ne contient et ne reçoit aucune information sur ton portefeuille :
il télécharge toute la liste ci-dessous, que tu détiennes les titres ou non."""
import json, datetime as dt, pathlib, xml.etree.ElementTree as ET, urllib.request
import yfinance as yf

RACINE = pathlib.Path(__file__).resolve().parent.parent
SORTIE = RACINE / "site/data/market.json"
LISTE = json.loads((RACINE / "scripts/titres.json").read_text(encoding="utf-8"))
FLUX = {
    "Franceinfo Éco": "https://www.francetvinfo.fr/economie.rss",
    "Le Monde Économie": "https://www.lemonde.fr/economie/rss_full.xml",
}

try:
    ancien = json.loads(SORTIE.read_text(encoding="utf-8"))
except Exception:
    ancien = {"titres": {}, "or_eur_g": None, "actus": []}

titres, echecs = {}, []
depuis = dt.date.today() - dt.timedelta(days=400)
for sym, nom in LISTE.items():
    try:
        t = yf.Ticker(sym)
        h = t.history(period="7d", auto_adjust=False)["Close"].dropna()
        divs = [{"date": d.date().isoformat(), "montant": round(float(m), 4)}
                for d, m in t.dividends.items()
                if dt.date.today() - dt.timedelta(days=365) < d.date() <= dt.date.today()]
        prochain = None
        try:
            ex = (t.calendar or {}).get("Ex-Dividend Date")
            if ex and ex >= dt.date.today():
                prochain = ex.isoformat()
        except Exception:
            pass
        titres[sym] = {"nom": nom, "cours": round(float(h.iloc[-1]), 4),
                       "veille": round(float(h.iloc[-2]), 4),
                       "dividendes": divs, "prochain": prochain}
    except Exception as e:
        echecs.append(f"{sym}: {e}")
        if sym in ancien["titres"]:
            titres[sym] = ancien["titres"][sym]

try:  # once d'or en dollars -> euros par gramme
    once = yf.Ticker("GC=F").history(period="5d")["Close"].dropna().iloc[-1]
    eurusd = yf.Ticker("EURUSD=X").history(period="5d")["Close"].dropna().iloc[-1]
    or_g = round(float(once / eurusd / 31.1034768), 2)
except Exception as e:
    echecs.append(f"or: {e}")
    or_g = ancien.get("or_eur_g")

actus = []
for source, url in FLUX.items():
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        racine = ET.fromstring(urllib.request.urlopen(req, timeout=20).read())
        for item in racine.findall(".//item")[:8]:
            actus.append({"titre": item.findtext("title", "").strip(),
                          "lien": item.findtext("link", "").strip(), "source": source})
    except Exception as e:
        echecs.append(f"{source}: {e}")

if not titres:
    raise SystemExit("Aucun cours récupéré :\n" + "\n".join(echecs))
SORTIE.write_text(json.dumps({"maj": dt.datetime.now(dt.timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
    "titres": titres, "or_eur_g": or_g, "actus": actus or ancien.get("actus", [])},
    ensure_ascii=False), encoding="utf-8")
print(len(titres), "titres ;", len(actus), "actus ; échecs :", echecs or "aucun")
