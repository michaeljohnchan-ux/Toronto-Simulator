"""Digest of the TTC GTFS feed for build_transit.py. Run: python3 -I transit_gtfs.py RAW_DIR. Reads RAW/opendata/merged-gtfs-ttc-routes-and-schedules/Complete_GTFS.zip, writes RAW/gtfs_digest.pkl."""
import sys
import zipfile, csv, io, collections, pickle, time
import pyarrow as pa, pyarrow.csv as pc, pyarrow.compute as C
t0=time.time()
z=zipfile.ZipFile(sys.argv[1]+'/opendata/merged-gtfs-ttc-routes-and-schedules/Complete_GTFS.zip')
rd=lambda n:list(csv.DictReader(io.TextIOWrapper(z.open(n),'utf-8-sig')))
print(rd('calendar.txt')); print(rd('calendar_dates.txt'))
routes={r['route_id']:r for r in rd('routes.txt')}; stops={s['stop_id']:s for s in rd('stops.txt')}
trips=[t for t in rd('trips.txt')]; print(len(trips))
sv=collections.Counter(t['service_id'] for t in trips); print(sv)
wk={t['trip_id']:t for t in trips if t['service_id']=='1'}
rep={}
for t in wk.values(): rep.setdefault((t['shape_id'],t['trip_headsign']),t['trip_id'])
first=pa.array(list(wk),pa.string()); repS=pa.array(list(rep.values()),pa.string())
dep={}; seqs=collections.defaultdict(list)
R=pc.open_csv(z.open('stop_times.txt'),read_options=pc.ReadOptions(block_size=1<<24),convert_options=pc.ConvertOptions(include_columns=['trip_id','arrival_time','departure_time','stop_id','stop_sequence','shape_dist_traveled'],column_types={'trip_id':pa.string(),'stop_id':pa.string(),'arrival_time':pa.string(),'departure_time':pa.string(),'stop_sequence':pa.int32(),'shape_dist_traveled':pa.string()}))
for b in R:
    a=b.filter(C.and_(C.equal(b['stop_sequence'],1),C.is_in(b['trip_id'],first)))
    for i,d in zip(a['trip_id'].to_pylist(),a['departure_time'].to_pylist()): dep[i]=d
    a=b.filter(C.is_in(b['trip_id'],repS))
    for r in a.to_pylist(): seqs[r['trip_id']].append((r['stop_sequence'],r['stop_id'],r['arrival_time'],r['departure_time'],r['shape_dist_traveled']))
print('st',time.time()-t0)
use={t['shape_id'] for t in wk.values()}; shp=collections.defaultdict(list)
R=pc.open_csv(z.open('shapes.txt'),convert_options=pc.ConvertOptions(column_types={'shape_id':pa.string()}))
for b in R:
    for r in b.to_pylist():
        if r['shape_id'] in use: shp[r['shape_id']].append((r['shape_pt_sequence'],r['shape_pt_lon'],r['shape_pt_lat'],r['shape_dist_traveled']))
sec=lambda s:sum(int(x)*k for x,k in zip(s.split(':'),(3600,60,1)))
P=collections.defaultdict(lambda:dict(dep=[]))
for i,t in wk.items():
    p=P[(t['route_id'],t['direction_id'],t['shape_id'],t['trip_headsign'])]
    if i in dep: p['dep'].append(sec(dep[i]))
for k,p in P.items(): p['dep'].sort(); p['stops']=[(a[1],stops[a[1]]['stop_name'],float(stops[a[1]]['stop_lon']),float(stops[a[1]]['stop_lat']),sec(a[2]),sec(a[3]),a[4]) for a in sorted(seqs[rep[(k[2],k[3])]])]
pickle.dump(dict(routes=routes,pat=dict(P),shapes={k:sorted(v) for k,v in shp.items()}),open(sys.argv[1]+'/gtfs_digest.pkl','wb')); print(len(P),len(shp),time.time()-t0)
