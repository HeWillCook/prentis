import json,re,sys
from collections import Counter,defaultdict
s=open(sys.argv[1]).read()
items={i['id']:i for i in json.loads(re.search(r'const ITEMS = (\[.*?\]);\nconst AREAS',s,re.S).group(1))}
kept=open(sys.argv[2]).read().split()
SLOT={1:'Inside a Beat (teacher composes it)',2:'Invisible: checker, teacher or app behaviour',3:'Artifacts library: Bank and Items',4:'A primary card on the desk',5:'An action on an existing card or selection',6:'A line on Progress',7:'⌘K command only',8:'Settings card (accessibility, class contract)',9:'Import / export flow'}
m="""X1 3 X2 4 X3 6 X4 2 X5 8 X7 4 X8 1 X9 1 X10 1 X11 4 X12 4 X13 2 X14 4 X15 4 X16 4
CO1 2 CO2 7 CO4 5 CO5 9 CO6 9 CO8 9 CO9 6 CO11 9 CO12 9 CO13 3 CO14 2 CO15 8 CO16 5 CO17 2 CO18 8 CO19 9 CO20 5
MA3 1 MA4 7 MA5 3 MA7 7 MA8 1 MA9 1 MA10 1 MA11 1 MA12 1 MA13 2 MA14 2 MA16 1 MA17 2 MA21 2 MA22 1 MA23 8 MA24 5 MA25 4
PH3 1 PH4 3 PH5 1 PH6 3 PH7 1 PH8 1 PH10 1 PH11 1 PH12 1 PH13 3 PH14 7 PH15 7 PH16 1 PH17 1 PH18 1 PH19 1 PH21 1 PH22 1 PH23 3 PH24 1 PH25 4 PH27 1 PH29 2 PH31 1 PH32 1
LS1 5 LS2 1 LS3 9 LS5 1 LS6 1 LS7 1 LS8 3 LS9 3 LS10 1 LS11 3 LS12 2 LS13 1 LS14 1 LS16 1 LS17 1 LS18 1 LS19 3 LS20 7 LS21 1 LS22 1 LS23 1 LS24 3 LS25 6 LS26 7 LS27 1 LS28 2 LS29 2
CS1 4 CS2 1 CS3 1 CS4 1 CS5 1 CS6 1 CS8 3 CS9 2 CS10 1 CS11 1 CS12 1 CS13 1 CS14 1 CS15 1 CS16 1 CS17 4 CS18 1 CS19 5 CS20 5 CS21 1 CS22 1 CS23 7 CS24 1 CS25 2 CS26 9 CS27 4 CS28 4
HU2 3 HU4 5 HU5 1 HU6 5 HU7 2 HU8 5 HU9 7 HU10 1 HU11 1 HU12 1 HU13 1 HU14 1 HU15 1 HU16 3 HU17 3 HU18 1 HU19 1 HU20 1 HU21 1 HU22 1 HU23 1 HU24 1 HU25 4 HU26 1 HU27 1 HU28 1 HU29 5 HU30 9 HU31 5 HU32 2 HU33 3
LA1 4 LA2 5 LA4 1 LA5 1 LA6 5 LA7 3 LA8 1 LA9 1 LA10 1 LA11 5 LA12 2 LA13 1 LA14 1 LA15 1 LA16 6 LA17 9 LA18 1 LA19 7 LA20 2 LA21 5 LA22 5 LA23 3 LA24 1 LA25 4 LA28 6 LA29 2 LA30 2
SO1 1 SO2 7 SO3 1 SO4 4 SO5 3 SO6 1 SO7 1 SO8 1 SO9 1 SO10 4 SO11 1 SO12 1 SO13 3 SO14 1 SO15 5 SO16 1 SO17 1 SO18 1 SO19 1 SO21 1 SO22 1 SO23 1 SO24 4 SO25 1 SO26 1 SO29 9 SO31 3 SO32 1
TP1 4 TP2 4 TP3 4 TP4 3 TP5 4 TP6 9 TP7 6 TP8 6 TP9 6 TP10 7 TP11 3 TP13 1 TP14 6 TP15 2 TP16 9 TP17 4 TP18 2 TP20 4 TP21 2 TP23 6 TP24 3 TP25 4 TP26 2 TP27 6 TP28 4 TP29 7 TP30 2
LX1 8 LX2 2 LX3 7 LX4 8 LX5 8 LX6 7 LX7 8 LX8 7 LX9 2 LX10 2 LX11 1 LX12 1 LX13 1 LX14 1 LX15 3 LX16 2 LX17 2 LX18 2 LX19 2 LX20 2 LX21 6 LX22 6 LX23 5 LX24 2"""
slot={}
for a,b in zip(m.split()[::2],m.split()[1::2]): slot[a]=int(b)
assert set(slot)==set(kept),(set(kept)-set(slot),set(slot)-set(kept))
PACK={
 'Math & statistics':'MA3 MA4 MA5 MA7 MA8 MA9 MA10 MA11 MA12 MA13 MA14 MA16 MA17 MA22 MA23 MA24 SO14 SO23 SO19',
 'Physics & engineering':'PH3 PH4 PH5 PH6 PH8 PH10 PH11 PH12 PH15 PH16 PH19 PH21 PH22 PH24 PH25 PH27 PH29 PH31 PH32',
 'Chemistry':'PH7 PH13 PH14 PH17 PH18 PH23',
 'Life sciences & medicine':' '.join(k for k in kept if k.startswith('LS')),
 'Computing':' '.join(k for k in kept if k.startswith('CS')),
 'Writing & humanities':'HU2 HU4 HU5 HU6 HU8 HU9 HU10 HU11 HU12 HU13 HU14 HU15 HU16 HU17 HU18 HU19 HU20 HU24 HU26 HU27 HU28 HU29 HU30 HU31 HU32 HU33',
 'Music':'HU21 HU22 HU23',
 'Languages':' '.join(k for k in kept if k.startswith('LA') and k not in ('LA25','LA28')),
 'Economics':'SO3 SO8 SO25 SO26',
 'Accounting & finance':'SO1 SO2 SO7 SO12 SO16 SO17 SO18 SO21 SO24 SO31',
 'Law & government':'SO4 SO5 SO6 SO10 SO11 SO13 SO15 SO29',
 'Business & social science':'SO9 SO22 SO32',
}
ADR='X14 CS1 CS16 CS17 CS28 CO11 CO12 LA10 LA24 LX10'.split()
packof={}
for p,ids in PACK.items():
    for i in ids.split(): packof[i]=p
EXAM='X11 TP1 TP2 TP3 TP4 TP5 TP6 TP7 TP8 TP9 TP10 TP11 TP13 TP14 TP15 TP16 TP17 TP18 TP20 TP21 TP23 TP24 TP25 TP26 TP27 TP28 TP29 TP30 MA25 HU25 LA25 CS27'.split()
D={'S':3,'S–M':5,'M':8,'M–L':14,'L':20}
def tier(k):
    if k in ADR: return 'ADR first'
    if k in EXAM: return 'Exam kit (core, appears with an exam date)'
    if k in packof: return 'Pack: '+packof[k]
    return 'Core'
T=defaultdict(list)
for k in kept: T[tier(k)].append(k)
tot=sum(D[items[k]['effort']] for k in kept)
print('kept',len(kept),'total dev-days',tot,'≈ weeks',round(tot/5,1))
for t,ks in sorted(T.items(),key=lambda x:(x[0]!='Core',x[0])):
    print(f"{t:45s} {len(ks):3d} items {sum(D[items[k]['effort']] for k in ks):4d} days  ", ' '.join(ks))
c=Counter(slot[k] for k in kept)
print()
for n in range(1,10): print(n, SLOT[n], c[n])
print('no new always-visible control (slots 1,2,3,5,7):', sum(c[n] for n in (1,2,3,5,7)))
json.dump({'slot':slot,'tier':{k:tier(k) for k in kept},'SLOT':SLOT},open(sys.argv[3],'w'),ensure_ascii=False)
for n in range(1,10): print(n, ' '.join(k for k in kept if slot[k]==n))
