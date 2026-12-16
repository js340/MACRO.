"""Builds public food data from tempo-food-db (USDA SR Legacy rows only), per 100 g.
US tables count fibre inside carbohydrate; UK and EU labels do not, so it is subtracted here."""
import json,re,sys
rows=[x for x in json.load(open(sys.argv[1])) if x['source']]
def r(v): return None if v is None else round(v,1)
def vals(x):
    c,fi=x['carbs_g'],x['fiber_g']; net=max(0,c-fi); s=x['sugar_g']
    if s is None and net==0: s=0
    if s is not None: s=min(s,net) if net>0 else 0
    return [round(x['kcal_per_100g']),r(x['protein_g']),r(x['fat_g']),r(net),r(s),r(fi)]
by={}
for x in rows: by.setdefault(x['name'],x)
common=[]; used=set()
for l in open('scripts/basics.txt'):
    if l.startswith('#') or not l.strip(): continue
    n,alt,src,por=[p.strip() for p in l.rstrip('\n').split('|')]
    P=[[q.rsplit(':',1)[0].strip(),float(q.rsplit(':',1)[1])] for q in por.split(';') if q.strip()]
    common.append([n,alt,P,*vals(by[src])]); used.add(src)
skip=re.compile(r'babyfood|infant formula|baby food|^usda commodity',re.I)
rest=[[n,*vals(x)] for n,x in sorted(by.items()) if n not in used and not skip.search(n)]
json.dump({'common':common,'rest':rest},open('src/foods.json','w'),separators=(',',':'),ensure_ascii=False)
print(len(common),len(rest))
