"""Downloads answer lists from Wikidata (CC0) into data/source/wikidata/.

    python -I scripts/fetch_wikidata.py [list ...]

One line per answer: name, number of Wikipedia-style pages about it in all
languages (how well known it is), other names separated by "|".
"""
import json, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data/source/wikidata"
KIND = "?x wdt:P31/wdt:P279* wd:%s."            # instances
SORT = "{?x wdt:P279+ wd:%s} UNION {?x wdt:P31 wd:%s}."    # subclasses and direct instances


def kind(*q): return " UNION ".join("{%s}" % (KIND % i) for i in q)
def sort(*q): return " UNION ".join("{%s}" % (SORT % (i, i)) for i in q)
def species(q): return f"?x wdt:P171* wd:{q}; wdt:P1843 ?common. FILTER(LANG(?common)='en')"
def group(*names): return "VALUES ?g {%s} ?top wdt:P225 ?g. ?x wdt:P171* ?top; wdt:P1843 ?common. FILTER(LANG(?common)='en')" % " ".join(f'"{n}"' for n in names)
def genus(*names): return "VALUES ?g {%s} ?top wdt:P225 ?g. ?x wdt:P171* ?top; wdt:P105 wd:Q34740." % " ".join(f'"{n}"' for n in names)
def direct(*q): return " UNION ".join("{?x wdt:P31 wd:%s}" % i for i in q)


# name: (pattern, fewest pages, most rows)
LISTS = {
    "bird": (species("Q5113"), 0, 12000),
    "beetle": (group("Coccinellidae", "Scarabaeidae", "Cerambycidae", "Lucanidae", "Carabidae", "Buprestidae", "Lampyridae", "Curculionidae", "Dytiscidae", "Tenebrionidae"), 0, 4000),
    "butterfly": (group("Papilionoidea"), 0, 4000),
    "moth": (group("Bombycoidea", "Noctuoidea", "Sesioidea"), 0, 3000),
    "bee": (group("Hymenoptera"), 0, 3000),
    "dragonfly": (group("Odonata", "Orthoptera", "Mantodea", "Hemiptera", "Diptera", "Blattodea"), 0, 5000),
    "mammal": (species("Q7377"), 0, 8000),
    "shark": (species("Q7372"), 0, 2000),
    "whale": (species("Q160"), 0, 1000),
    "cephalopod": (species("Q128257"), 0, 1000),
    "dog": (kind("Q39367"), 1, 2000),
    "cheese": (sort("Q10943") , 1, 3000),
    "vegetable": (sort("Q11004"), 1, 1500),
    "fruit": (sort("Q3314483"), 1, 1500),
    "spice": (sort("Q42527"), 1, 1500),
    "drink": (sort("Q40050"), 2, 4000),
    "cocktail": (kind("Q134768"), 1, 2000),
    "candy": (sort("Q185583"), 1, 2000),
    "instrument": (sort("Q34379"), 1, 4000),
    "job": (direct("Q28640", "Q12737077"), 1, 6000),
    "clothes": (sort("Q11460"), 1, 4000),
    "colour": (direct("Q1075"), 1, 1500),
    "boardgame": (kind("Q131436"), 1, 5000),
    "videogame": ("?x wdt:P31 wd:Q7889.", 5, 9000),
    "superhero": ("{?x wdt:P106 wd:Q188784} UNION {?x wdt:P31/wdt:P279* wd:Q188784}", 1, 3000),
    "greek": (kind("Q22988604", "Q22989102"), 2, 4000),
    "dance": (sort("Q11639"), 1, 3000),
    "shop": (kind("Q507619"), 2, 4000),
    "subject": (direct("Q11862829"), 5, 2000),
    "shape": ("{?x wdt:P31 wd:Q815741} UNION {?x wdt:P279/wdt:P279? wd:Q815741}", 1, 1500),
    "moon": (kind("Q2537"), 5, 500),
    "constellation": (kind("Q8928"), 5, 200),
    "tool": (sort("Q2578402", "Q1327701", "Q1494647", "Q11789812"), 2, 3000),
    "vehicle": (sort("Q42889"), 2, 4000),
    "carbrand": (kind("Q786820"), 3, 3000),
    "disney": ("VALUES ?studio {wd:Q191224 wd:Q127552 wd:Q1047410} ?x wdt:P272 ?studio; wdt:P31/wdt:P279* wd:Q11424.", 3, 2000),
    "cat": (kind("Q43577"), 1, 500),
    # Named groups, because "every theropod that isn't a bird" takes Wikidata too long.
    "dinosaur": (genus("Sauropodomorpha", "Thyreophora", "Ornithopoda", "Marginocephalia", "Ceratosauria", "Tyrannosauroidea", "Allosauroidea", "Megalosauroidea", "Ornithomimosauria",
                       "Therizinosauria", "Oviraptorosauria", "Dromaeosauridae", "Troodontidae", "Compsognathidae", "Coelophysoidea", "Alvarezsauria"), 3, 2500),
    "pterosaur": (genus("Pterosauria", "Plesiosauria", "Ichthyosauria", "Mosasauridae"), 4, 500),
    "fish": (group("Actinopterygii", "Actinopteri", "Chondrichthyes", "Dipnoi", "Coelacanthiformes", "Myxini"), 0, 9000),
    "reptile": (group("Squamata", "Testudines", "Crocodilia", "Rhynchocephalia", "Amphibia"), 0, 6000),
    "myth": (direct("Q2239243", "Q24336068") + " UNION {?x wdt:P279 wd:Q2239243}", 3, 2000),
    "language": (direct("Q34770", "Q33742", "Q1288568"), 12, 3000),
    "island": (kind("Q23442"), 15, 3000),
    "river": (direct("Q4022"), 15, 3000),
    "uscity": ("?x wdt:P31/wdt:P279* wd:Q1093829.", 20, 3000),
    "attraction": (direct("Q570116", "Q4989906", "Q839954", "Q12280", "Q23413", "Q33506", "Q207694", "Q12518", "Q483110", "Q39614", "Q16560"), 25, 3000),
    "dessert": (sort("Q182940", "Q13276", "Q13270"), 1, 2500),
    "soup": (sort("Q41415"), 1, 1200),
    "pasta": (sort("Q178"), 1, 800),
    "fastfood": (kind("Q18534542"), 1, 2500),
    "film": (direct("Q11424", "Q29168811", "Q202866", "Q229390", "Q24856"), 17, 9000),
    "tvshow": ("?x wdt:P31/wdt:P279? wd:Q5398426.", 14, 5000),
    "band": (direct("Q215380", "Q5741069", "Q216337", "Q641066", "Q9212979", "Q56816954"), 10, 5000),
    "cartoon": (kind("Q15711870"), 4, 3000),
    "hobby": (direct("Q47728"), 1, 2000),
    "sport": (sort("Q31629") + " UNION {?x wdt:P31 wd:Q31629}", 1, 3000),
}


def ask(query):
    req = urllib.request.Request("https://query.wikidata.org/sparql",
        data=urllib.parse.urlencode({"query": query, "format": "json"}).encode(),
        headers={"User-Agent": "word-list-builder/1.0", "Accept": "application/sparql-results+json"})
    with urllib.request.urlopen(req, timeout=70) as r:
        return json.load(r)["results"]["bindings"]


def tries(query):
    for attempt in range(3):
        try: return ask(query)
        except Exception as e:
            error = e
            time.sleep(3 * (attempt + 1))
    raise error


def fetch(name):
    pattern, fewest, most = LISTS[name]
    common = "?common" in pattern
    found = f"WITH {{ SELECT DISTINCT ?x {'?common' if common else ''} WHERE {{ {pattern} }} }} AS %found"
    want = "INCLUDE %found. hint:Prior hint:runFirst true. ?x wikibase:sitelinks ?n."
    if fewest: want += f" FILTER(?n >= {fewest})"
    try:
        if common:
            # The article title comes first, unless it's just the Latin name.
            rows = tries(f"SELECT ?x ?n ?label {found} WHERE {{ {want} ?x rdfs:label ?label; wdt:P225 ?latin. FILTER(LANG(?label)='en' && STR(?label) != ?latin) }}")
            rows += tries(f"SELECT ?x ?n ?common {found} WHERE {{ {want} }}")
        else:
            rows = tries(f"SELECT ?x ?n ?label {found} WHERE {{ {want} ?x rdfs:label ?label. FILTER(LANG(?label)='en') }}")
            rows += tries(f"SELECT ?x ?n ?alias {found} WHERE {{ {want} ?x skos:altLabel ?alias. FILTER(LANG(?alias)='en') }}")
    except Exception as e:
        return f"{name}: FAILED {e}"
    things = {}
    for r in rows:
        links, names = things.setdefault(r["x"]["value"], (int(r["n"]["value"]), []))
        text = next(r[f]["value"] for f in ("label", "common", "alias") if f in r)
        text = " ".join(text.replace("|", " ").split())
        if text and text not in names: names.append(text)
    best = sorted(things.values(), key=lambda t: (-t[0], t[1][0]))[:most]
    (OUT / f"{name}.tsv").write_text("".join(f"{n[0]}\t{links}\t{'|'.join(n[1:])}\n" for links, n in best))
    return f"{name}: {len(best)}  {', '.join(n[0] for _, n in best[:5])}"


OUT.mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(4) as pool:            # Wikidata allows five at a time
    for line in pool.map(fetch, sys.argv[1:] or LISTS): print(line, flush=True)
