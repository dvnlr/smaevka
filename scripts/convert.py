from html.parser import HTMLParser
from pathlib import Path
from decimal import Decimal
from datetime import datetime
import hashlib, json, sys, re

class Table(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.rows = []
        self.cell = None
        self.feed(path.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.row = []
        elif tag in ('td','th'):
            self.cell = ''

    def handle_data(self, data):
        if self.cell is not None:
            self.cell += data

    def handle_endtag(self, tag):
        if tag in ('td','th'):
            self.row.append(re.sub('[\u200b-\u200f\ufeff]', '', self.cell).strip())
            self.cell = None
        elif tag == 'tr' and self.row and self.row[0].isdigit():
            self.rows.append(self.row)

def number(s):
    return Decimal(''.join(s.split()).replace(',','.'))

source = Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Downloads/Качалка'
folder = Path('private')
folder.mkdir(exist_ok=True)
ref = Table(source/'Лист2.html').rows
names = {r[1]: 'ex'+r[0] for r in ref if r[1]}
catalog = [dict(id=i,name=n) for n,i in names.items()]
extra = dict(dates=[r[4] for r in ref if r[4]],pairs=[])
entries = []
for r in Table(source/'Лист1.html').rows:
    line=int(r[0])
    if line==1: continue
    if any(r[6:]): extra['pairs'].append([s for s in r[6:] if s])
    if not any(r[1:6]): continue
    try:
        n,w,c,d,v=r[1:6]
        grams=number(w)*1000
        assert grams>0 and grams%10==0 and int(c)>0
        date=datetime.strptime(d,'%d.%m.%Y').date().isoformat()
        entries.append(dict(id=f'sheet1-{line}',exercise=names[n],date=date,grams=int(grams),
                            reps=int(c),pos=line,source=dict(row=line,volume=v or None,quantity=c,weight=w)))
    except Exception as e:
        raise ValueError(f'Лист1, строка {line}: {r[1:6]}') from e

days = sorted({e['date'] for e in entries})
volume=sum(e['grams']*e['reps'] for e in entries)
filled=sum(e['source']['volume'] is not None for e in entries)
counts=[len(entries),len(days),len(names),len(set(e['exercise'] for e in entries)),filled,
        sum(e['reps'] for e in entries),volume,days[0],days[-1]]
rows = [[x['id'],x['name']] for x in catalog] + [
    [e['pos'],e['date'],e['exercise'],e['grams'],e['reps'],e['source']['volume']] for e in entries]
digest = hashlib.sha256(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
expected = json.loads((Path(__file__).resolve().parents[1]/'src/import.json').read_text())['sheetFingerprint']
if digest != expected or len(extra['pairs'])!=6:
    raise ValueError('Расхождение с контрольными значениями')
data=dict(schema=1,kind='import',diary='sheet-v1',version=1,created=datetime.now().astimezone().isoformat(timespec='seconds'),
          exercises=catalog,entries=entries,meta=dict(dataset='sheet-v1',extra=extra))
def write(path,obj):
    Path(path).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
write(folder/'history.json',data)
write('src/catalog.json',catalog)
(folder/'report.md').write_text(f"""# Сверка переноса

{days[0]} — {days[-1]} · тренировочных дней {len(days)} · {len(entries)} записей.
В справочнике {len(names)} упражнений, с результатами {counts[3]}.
Исходный объём указан в {filled} строках, пропущен в {len(entries)-filled}.
Сумма количества {counts[5]}, расчётный объём {volume/1000} кг.
Количество трактуется как повторы. Исходные поля сохранены.
Повторяющиеся записи сохранены по отдельности.
""",encoding='utf8')
