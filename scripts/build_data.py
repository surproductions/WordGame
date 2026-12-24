"""Builds data/categories.json and data/words.txt.

Setup (any folder you like, passed as the only argument):
    pip install wordfreq
    npm i --prefix DIR corpora@0.0.1 an-array-of-english-words@2.0.0 naughty-words@1.2.0 world-countries@5.1.0
    python -I scripts/build_data.py DIR

The head of every category is ranked by hand in data/source/categories.txt.
Extra answers from the open datasets are added after it, ordered by how often
each one turns up in written English, so obscure-but-right answers are accepted.
"""
import json, re, sys, unicodedata
from pathlib import Path
from wordfreq import zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
MODS = Path(sys.argv[1]).resolve() / "node_modules"
CORPORA = MODS / "corpora" / "data"

GROUPS = {
    "Animals": "farm wild bird sea insect dog",
    "Food and drink": "fruit veg pizza icecream breakfast cheese herb drink sandwich candy",
    "Places": "country europe africa capital city beach space",
    "Pop culture": "boardgame videogame superhero disney carbrand shop dance greek shakespeare president sport instrument",
    "Everyday": "job kitchen bathroom school garage clothes colour flower tree body vehicle shape subject element winter round fear pocket trait",
}
TAILS = {
    "sea": [("foods/fish", "fish"), ("foods/shellfish", "shellfish")],
    "dog": [("animals/dogs", "dogs")],
    "fruit": [("foods/fruits", "fruits")],
    "veg": [("foods/vegetables", "vegetables")],
    "herb": [("foods/herbs_n_spices", None)],
    "sport": [("sports/sports", "sports")],
    "instrument": [("music/instruments", "instruments")],
    "job": [("humans/occupations", "occupations")],
    "flower": [("plants/flowers", "flowers")],
    "colour": [("colors/crayola", "colors"), ("colors/web_colors", "colors")],
    "clothes": [("objects/clothing", "clothes")],
    "element": [("science/elements", "elements")],
    "greek": [("mythology/greek_gods", "greek_gods"), ("mythology/greek_titans", "greek_titans"),
              ("mythology/greek_monsters", "greek_monsters")],
}


PROPER = set("dog candy country europe africa capital city shop greek shakespeare president boardgame videogame superhero disney carbrand".split())
SMALL = set("a an and as at by d for from in it of on or the to with".split())
CAPS = set("usa uk bmw mg vw gmc byd ds tvr gta cs2 csgo wow fifa jfk fdr lbj jqa cvs rei ikea asda jd tk tj wh drc dr dc hw us ii iii iv v vi viii co-op h&m b&q m&s m&ms".split()) - {"co-op", "dr", "us", "wow"}


def title(s):
    """"the lion king" to "The Lion King", for answers that are names."""
    words = s.split(" ")
    def one(i, w):
        if w == "m&ms": return "M&Ms"
        if s == "chester a arthur": return w.capitalize()
        if w in CAPS: return w.upper()
        if i and w in SMALL: return w
        return re.sub(r"(^|-)(\w)", lambda m: m[1] + m[2].upper(), w)
    return " ".join(one(i, w) for i, w in enumerate(words))


def key(s):
    """Must stay in step with key() in js/engine.js."""
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c)).replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]", "", s).strip()
    s = re.sub(r"^(the|a|an) (?=.)", "", s)
    return s.replace(" ", "")


def forms(k):
    out = {k, k + "s", k + "es"}
    if len(k) > 3 and k.endswith("s"): out.add(k[:-1])
    if len(k) > 4 and k.endswith("es"): out.add(k[:-2])
    if len(k) > 4 and k.endswith("ies"): out.add(k[:-3] + "y")
    return out


def strings(node):
    if isinstance(node, str): yield node
    elif isinstance(node, dict):
        name = next((node[f] for f in ("name", "color", "element") if isinstance(node.get(f), str)), None)
        if name: yield name
        else:
            for k, v in node.items():
                if k not in ("description", "source"): yield from strings(v)
    elif isinstance(node, list):
        for v in node: yield from strings(v)


def tail(cid):
    if cid in ("country", "europe", "africa", "capital"):
        for c in json.loads((MODS / "world-countries" / "countries.json").read_text()):
            if not (c.get("independent") or c["cca2"] in ("TW", "PS", "XK")): continue
            if cid == "europe" and c["region"] != "Europe": continue
            if cid == "africa" and c["region"] != "Africa": continue
            yield from (c["capital"] if cid == "capital" else [c["name"]["common"]])
    for path, field in TAILS.get(cid, []):
        doc = json.loads((CORPORA / f"{path}.json").read_text())
        yield from strings(doc[field] if field and field in doc else doc)


rude = {w.lower() for w in json.loads((MODS / "naughty-words" / "en.json").read_text())}
group_of = {c: g for g, cs in GROUPS.items() for c in cs.split()}
cats = []
for line in (ROOT / "data/source/categories.txt").read_text().splitlines():
    if not line.strip() or line.startswith("#"): continue
    cid, prompt, body = line.split("|")
    seen, items = set(), []
    for entry in body.split(","):
        names = [n.strip() for n in entry.split("=") if n.strip()]
        fresh = [n for n in names if key(n) not in seen]
        if not fresh or fresh[0] != names[0]: continue
        for n in fresh: seen |= forms(key(n))
        items.append("=".join(fresh))
    head = len(items)
    extra = []
    for name in tail(cid):
        name = re.sub(r"\s+", " ", re.sub(r"\(.*?\)", "", name)).strip().lower()
        if not 2 < len(name) <= 28 or re.search(r"[/,=;:]", name) or key(name) in seen: continue
        seen |= forms(key(name))
        extra.append(name)
    extra.sort(key=lambda n: -zipf_frequency(n, "en"))
    items += extra
    hidden = [i for i, n in enumerate(items) if n.split("=")[0] in rude]
    if cid in PROPER: items = ["=".join(title(n) for n in e.split("=")) for e in items]
    cats.append(dict(id=cid, group=group_of[cid], prompt=prompt, hidden=hidden, answers=items))
    print(f"{cid:12} ranked {head:4}  added {len(extra):4}")

(ROOT / "data/categories.json").write_text(
    "[\n" + ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in cats) + "\n]\n")

# Words, most used first; the ones with no measurable use follow alphabetically.
words = [w for w in json.loads((MODS / "an-array-of-english-words" / "index.json").read_text())
         if re.fullmatch(r"[a-z]{2,}", w) and not {w, w.removesuffix("s"), w.removesuffix("es")} & rude]
freq = {w: zipf_frequency(w, "en", wordlist="large") for w in words}
used = sorted((w for w in words if freq[w] > 0), key=lambda w: (-freq[w], w))
rest = sorted(w for w in words if freq[w] == 0)
(ROOT / "data/words.txt").write_text(f"{len(used)}\n" + "\n".join(used + rest) + "\n")
print("categories", len(cats), "words", len(used), "+", len(rest))
