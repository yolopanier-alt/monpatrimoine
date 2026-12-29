"""Récupère uniquement des actualités publiques (flux RSS).
Aucune donnée personnelle ici : les cours sont chargés directement par l'appli."""
import json, datetime as dt, pathlib, xml.etree.ElementTree as ET, urllib.request

SORTIE = pathlib.Path(__file__).resolve().parent.parent / "site/data/market.json"
FLUX = {
    "Franceinfo Éco": "https://www.francetvinfo.fr/economie.rss",
    "Le Monde Économie": "https://www.lemonde.fr/economie/rss_full.xml",
}
actus, echecs = [], []
for source, url in FLUX.items():
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        racine = ET.fromstring(urllib.request.urlopen(req, timeout=20).read())
        for item in racine.findall(".//item")[:8]:
            actus.append({"titre": item.findtext("title", "").strip(),
                          "lien": item.findtext("link", "").strip(), "source": source})
    except Exception as e:
        echecs.append(f"{source}: {e}")
if not actus:
    raise SystemExit("Aucune actualité récupérée :\n" + "\n".join(echecs))
SORTIE.write_text(json.dumps({"maj": dt.datetime.now(dt.timezone.utc).strftime("%d/%m/%Y %H:%M UTC"),
                              "actus": actus}, ensure_ascii=False), encoding="utf-8")
print(len(actus), "actus ; échecs :", echecs or "aucun")
