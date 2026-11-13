import json,urllib.request,urllib.error,concurrent.futures,re,html
from collections import Counter
AUDIT='/home/ramses/Code/total-health-supply/.audit/'
base='https://total-health-supply-marketing.vercel.app'
manifest=json.load(open(AUDIT+'sanity-publication-plan-20261105.json'))['manifest']
paths=['/']+['/'+d['slug'] for d in manifest if d['slug']]+['/contact','/studio']
def probe(path):
 try:
  r=urllib.request.urlopen(base+path,timeout=45);body=r.read().decode();status=r.status;headers=r.headers
 except urllib.error.HTTPError as e:status=e.code;body=e.read().decode();headers=e.headers
 headings=[html.unescape(re.sub('<[^>]+>','',h)) for h in re.findall(r'<h1[^>]*>(.*?)</h1>',body)]
 return {'path':path,'status':status,'headings':headings,'canonical':re.findall(r'<link rel="canonical" href="([^"]+)',body)[:1],'robots':re.findall(r'<meta name="robots" content="([^"]+)',body)[:1],'cache':headers.get('x-vercel-cache'),'localhost':bool(re.search(r'https?://localhost',body)),'internalMerchandisingCopy':'Retail is set by THS merchandising' in body,'syntheticHeading':any('Synthetic' in h or 'fixture' in h.lower() for h in headings),'passed':status==200 and (len(headings)==1 or path=='/studio')}
rows=list(concurrent.futures.ThreadPoolExecutor(max_workers=4).map(probe,paths))
report={'origin':base,'routes':rows,'passed':all(r['passed'] and not r['localhost'] and not r['internalMerchandisingCopy'] and not r['syntheticHeading'] for r in rows),'scope':'Anonymous HTTP after publication; no browser sign-in, message, payment, domain, or backend changes.'}
json.dump(report,open(AUDIT+'sanity-publication-http-20261105.json','w'),indent=2)
print(json.dumps(report,indent=2))
if not report['passed']:raise SystemExit(1)
