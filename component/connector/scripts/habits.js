// Versioned local civil dates. UTC is only the grid for weekday arithmetic.
const DAY = 86400000
function ordinal(day) {
  const n = Date.parse(day+'T00:00:00Z')/DAY
  if (!Number.isInteger(n) || day < '0001-01-01' || stamp(n) !== day) throw Error('Invalid date')
  return n
}
function stamp(n) { return new Date(n*DAY).toISOString().slice(0,10) }
function weekday(n) { return String(1+((n+3)%7+7)%7) }
function today(zone, context) {
  if (zone === context.timeZone) {
    ordinal(context.today)
    return context.today
  }
  const t = Math.floor(Date.parse(context.now)/60000)
  const values = timelines[zoneIndex[zone]]
  if (!Array.isArray(values) || !Number.isFinite(t) || t<values[0] || t>=Date.UTC(2041,0,1)/60000) {
    throw Error('Unsupported time zone or date')
  }
  let i=0
  while (i+2<values.length && values[i+2]<=t) i+=2
  return stamp(Math.floor((t+values[i+1])/1440))
}

function planAt(h, date) {
  for (let i=h.plans.length-1; i>=0; --i) if (h.plans[i].from<=date) return h.plans[i]
}
function due(h, date) {
  const plan = planAt(h,date)
  if (plan && date>=h.start && (!plan.end || date<=plan.end) &&
      plan.state==='active' && plan.days.includes(weekday(ordinal(date)))) return plan
}

// Count whole weeks without walking every day. Missing rest days, pauses and
// tomorrow's schedule can never enter the denominator or reset a streak.
function statistics(h, date, logs) {
  let scheduled=0, done=0, streak=0
  const end=ordinal(date)
  for (let i=0;i<h.plans.length;i++) {
    const p=h.plans[i]
    if (p.state!=='active' || p.from>date) continue
    const a=ordinal(p.from)
    const b=Math.min(end,p.end?ordinal(p.end):end,h.plans[i+1]?ordinal(h.plans[i+1].from)-1:end)
    if (b<a) continue
    const weeks=Math.floor((b-a+1)/7)
    scheduled+=weeks*p.days.length
    for (let n=a+weeks*7;n<=b;n++) if (p.days.includes(weekday(n))) scheduled++
  }
  for (const row of logs.values()) {
    if (row.date<=date && row.count >= (due(h,row.date)?.target ?? Infinity)) done++
  }
  for (let i=h.plans.length-1;i>=0;i--) {
    const p=h.plans[i]
    if (p.state!=='active' || p.from>date) continue
    const first=ordinal(p.from)
    const last=Math.min(end,p.end?ordinal(p.end):end,h.plans[i+1]?ordinal(h.plans[i+1].from)-1:end)
    for (let n=last;n>=first;n--) {
      if (!p.days.includes(weekday(n))) continue
      if (logs.get(stamp(n))?.count >= p.target) streak++
      else if (n!==end) return {scheduled,done,streak}
    }
  }
  return {scheduled,done,streak}
}

function readAll(sdk, query, revision) {
  const rows=[]
  for (let page=0;page<7;page++) {
    const request={...query,limit:500,offset:rows.length}
    if (revision!==undefined) request.revision=revision
    const result=sdk.operations.read('records',request)
    if (!Number.isSafeInteger(result.revision) || (revision!==undefined && revision!==result.revision)) throw Error('Conflict')
    revision=result.revision
    rows.push(...result.items)
    if (result.total!==undefined?rows.length===result.total:!result.partial) return {revision,rows}
    if (!result.items.length) break
  }
  throw Error('Narrow the selection')
}
function progressText(count,plan) {
  return plan?(String(count)+' / '+plan.target+' '+plan.unit).trim():'—'
}
function describe(h, now, logs) {
  const p=due(h,now)
  const latest=h.plans[h.plans.length-1]
  const {scheduled,done,streak}=statistics(h,now,logs)
  const count=logs.get(now)?.count ?? 0
  const target=p?.target ?? 0
  const progress=progressText(count,p)
  return {id:h.id,version:h.version,title:h.title,date:now,zone:h.zone,dayKey:h.id+'.'+now,
    status:{active:"●",paused:"Ⅱ",archived:"□"}[latest.state],start:h.start,...latest,remind:h.remind,time:h.time,count,progress,
    remaining:Math.max(0,target-count),streak,scheduled,done,...(scheduled?{rate:done/scheduled}:{})}
}
function overview(input,sdk) {
  const {section,id}=input
  const {revision,rows}=readAll(sdk,{filter:{kind:'habit'},...(id?{ids:[id]}:{})})
  const data=new Map(rows.map(h=>[h.id,new Map()]))
  const onlyToday=section==='remaining'
  const dates=rows.map(h=>today(h.zone,sdk.context))
  if (!rows.length) return onlyToday?{items:[]}:{items:[],revision}
  const query={filter:{kind:'day',...(id?{owner:id}:{})},where:[{field:'count',op:'gt',value:0}],
    fields:['owner','count','date','id']}
  if (onlyToday || section==='calendar' || section==='history') {
    const focus=input.date??[...dates].sort()[0]
    const from=onlyToday||(section==='history'&&input.date)?focus:stamp(ordinal(focus)-90)
    query.where.push({field:'date',op:'gte',value:from})
  }
  for (const day of readAll(sdk,query,revision).rows) {
    if (day.id!==day.owner+'.'+day.date) throw Error('Invalid day key')
    data.get(day.owner)?.set(day.date,day)
  }
  const items=[]
  const calendar=new Map()
  for (const [i,h] of rows.entries()) {
    const now=dates[i], logs=data.get(h.id)
    if (section==='calendar' || section==='history') {
      const middle=ordinal(input.date||now)
      const exact=section==='history' && input.date
      for (let n=exact?middle:middle-90;n<=(exact?middle:middle+30);n++) {
        const date=stamp(n), p=due(h,date)
        if (!p) continue
        const count=logs.get(date)?.count ?? 0
        const title=(count>=p.target?'✓ ':'')+h.title+' '+count+'/'+p.target+' '+p.unit
        if (section==='history') items.push({id:h.id,dayKey:h.id+'.'+date,date,title:h.title,count,target:p.target,unit:p.unit,zone:h.zone,progress:progressText(count,p)})
        else {
          if (!calendar.has(date)) calendar.set(date,[])
          calendar.get(date).push(title.trim())
        }
      }
    } else if (onlyToday) {
      const p=due(h,now), count=logs.get(now)?.count ?? 0
      if (p && count<p.target) items.push({id:h.id,dayKey:h.id+'.'+now,date:now,title:h.title,remaining:p.target-count,unit:p.unit,balance:(String(p.target-count)+" "+p.unit).trim()})
    } else {
      const item=describe(h,now,logs)
      if (section==='plans' || item.remaining>0) items.push(item)
    }
  }
  if (onlyToday) return {items}
  for (const [date,titles] of calendar) items.push({id:date,date,title:titles.join(' · ')})
  return {revision,items}
}

function validTime(time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Expected HH:mm')
  return time
}
function planFields(input, old, from) {
  const mode=input.mode??old?.mode??'check'
  const days=input.days??old?.days??['1','2','3','4','5','6','7']
  const target=mode==='check'?1:input.target??old?.target
  const unit=mode==='check'?'':(input.unit??old?.unit??'').trim()
  const end=input.end??old?.end??''
  if (!days.length || new Set(days).size!==days.length || days.some(x=>!(/^[1-7]$/).test(x))) throw Error('Invalid weekdays')
  if (!Number.isSafeInteger(target) || target<1 || target>1000000 || (mode==='count' && !unit)) throw Error('Specify count and unit')
  if (end && ordinal(end)<ordinal(from)) throw Error('End precedes effective day')
  return {from,mode,days:[...days].sort(),target,unit,end,state:old?.state??'active'}
}
function newHabit(input,sdk) {
  const zone=(input.zone||sdk.context.timeZone).trim()
  const start=input.start||today(zone,sdk.context)
  ordinal(start)
  if (!input.title?.trim() || !Array.isArray(timelines[zoneIndex[zone]])) throw Error('Provide title and IANA zone')
  return {kind:'habit',id:input.id,title:input.title.trim(),start,zone,plans:[planFields(input,null,start)],
    remind:input.remind??false,time:validTime(input.time??'09:00')}
}
function revise(h,input,now) {
  const prior=h.plans.at(-1)
  if (input.action==='edit') {
    const tomorrow=stamp(ordinal(now)+1)
    const from=h.start>tomorrow?h.start:tomorrow
    const next=planFields(input,prior,from)
    const title=(input.title??h.title).trim()
    if (!title) throw Error('Provide a title')
    return {...h,title,plans:[...h.plans.filter(p=>p.from<from),next],
      remind:input.remind??h.remind,time:validTime(input.time??h.time)}
  }
  // State takes effect at once. Carry a pending target edit forward on resume.
  const state={pause:'paused',resume:'active',archive:'archived'}[input.action]
  if (!state) throw Error('Unknown change')
  const from=h.start>now?h.start:now
  const active=planAt(h,from)
  const before=h.plans.filter(p=>p.from<from)
  const future=h.plans.filter(p=>p.from>from).map(p=>({...p,state}))
  if (active.state===state) throw Error('Already in requested state')
  return {...h,plans:[...before,{...active,from,state},...future]}
}

function logDay(h,input,now,previous) {
  const date=input.date??now, p=due(h,date)
  if (!p || date>now) throw Error('Not a scheduled day')
  const old=previous?.count??0
  let count
  switch(input.action) {
    case 'check': count=Math.max(old,p.target); break
    case 'set': count=input.amount; break
    case 'add':
      if (p.mode!=='count'||!Number.isSafeInteger(input.amount)||input.amount<=0) throw Error('Specify a positive amount')
      count=old+input.amount
      break
    case 'undo':
      if (previous?.previous===undefined) throw Error('Nothing to undo')
      count=previous.previous
      break
    default: throw Error('Unknown change')
  }
  if (!Number.isSafeInteger(count)||count<0||count>1000000000||(p.mode==='check'&&count>1)) throw Error('Invalid value')
  if (count===old) throw Error('Already recorded')
  const row={...previous,kind:'day',id:h.id+'.'+date,owner:h.id,title:h.title,zone:h.zone,date,count,alarm:false}
  if (input.action==='undo') delete row.previous
  else row.previous=old
  return row
}

// Aides schedules dated records, not background script writes. Refresh the
// next fortnight in the same reviewed commit. Unchanged slots keep their
// identities and versions. Old claims cannot survive a pause or completion.
function notices(sdk,h,now,records,revision) {
  const first=h.start>now?h.start:now
  const dates=Array.from({length:14},(_,i)=>stamp(ordinal(first)+i))
  const active=readAll(sdk,{filter:{owner:h.id,alarm:true}},revision).rows
  if (!active.length && !h.remind) return
  const previous=new Map(active.map(row=>[row.date,row]))
  if (h.remind) {
    const ids=dates.map(date=>h.id+'.'+date)
    for (const row of readAll(sdk,{ids},revision).rows) previous.set(row.date,row)
  }
  const changes=new Map(records.filter(r=>r.kind==='day').map(row=>[row.date,row]))
  for (const date of new Set([...dates,...previous.keys()])) {
    const old=previous.get(date)
    const row=changes.get(date)??old
    const plan=h.remind&&dates.includes(date)&&due(h,date)
    const alarm=!!plan && (row?.count??0)<plan.target
    if (!alarm&&!row?.alarm) continue
    if (row?.alarm===alarm && row.time===h.time && row.title===h.title) continue
    const slot=row??{id:h.id+'.'+date,kind:'day',owner:h.id,date,zone:h.zone,count:0}
    if (slot.id!==h.id+'.'+date || slot.owner!==h.id) throw Error('Invalid reminder')
    Object.assign(slot,{alarm,time:h.time,title:h.title})
    if (!changes.has(date)) records.push(slot)
  }
}

function prepare(input,sdk) {
  const {action,id,revision}=input
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id)||!Number.isSafeInteger(revision)) throw Error('Invalid identity or revision')
  const {rows}=readAll(sdk,{ids:[id]},revision)
  const create=action==='create'
  if (create?rows.length:rows[0]?.kind!=='habit') throw Error('Review current habit')
  let h=create?newHabit(input,sdk):rows[0]
  const now=today(h.zone,sdk.context)
  const records=[]
  let date=now, value=0, unit=''
  if (['check','set','add','undo'].includes(action)) {
    date=input.date??now
    ordinal(date)
    const previous=readAll(sdk,{ids:[id+'.'+date]},revision).rows[0]
    if (previous && (previous.kind!=='day'||previous.owner!==id||previous.date!==date)) throw Error('Invalid record')
    const row=logDay(h,input,now,previous)
    records.push(row)
    value=row.count
    unit=due(h,date).unit
  } else {
    if (!create) h=revise(h,input,now)
    date=action==='edit'||create?h.plans.at(-1).from:now
    records.push(h)
  }
  notices(sdk,h,now,records,revision)
  if (h.plans.length>128 || records.length>32) throw Error('Review dataset capacity')
  const batch={records,revision}
  // Page forms consume the exact same staged batch the Agent sends for review.
  return {...batch,title:h.title,date,zone:h.zone,value,unit,proposal:{operation:'save',input:batch}}
}

function main(input,sdk) {
  return input.action?prepare(input,sdk):overview(input,sdk)
}

// Generated offsets from Node ICU tzdata 2026e via tools/zones.mjs
const zoneIndex = {
  "Africa/Abidjan": 0,
  "Africa/Accra": 0,
  "Africa/Addis_Ababa": 1,
  "Africa/Algiers": 2,
  "Africa/Asmera": 1,
  "Africa/Bamako": 0,
  "Africa/Bangui": 2,
  "Africa/Banjul": 0,
  "Africa/Bissau": 0,
  "Africa/Blantyre": 3,
  "Africa/Brazzaville": 2,
  "Africa/Bujumbura": 3,
  "Africa/Cairo": 4,
  "Africa/Casablanca": 5,
  "Africa/Ceuta": 6,
  "Africa/Conakry": 0,
  "Africa/Dakar": 0,
  "Africa/Dar_es_Salaam": 1,
  "Africa/Djibouti": 1,
  "Africa/Douala": 2,
  "Africa/El_Aaiun": 5,
  "Africa/Freetown": 0,
  "Africa/Gaborone": 3,
  "Africa/Harare": 3,
  "Africa/Johannesburg": 3,
  "Africa/Juba": 7,
  "Africa/Kampala": 1,
  "Africa/Khartoum": 3,
  "Africa/Kigali": 3,
  "Africa/Kinshasa": 2,
  "Africa/Lagos": 2,
  "Africa/Libreville": 2,
  "Africa/Lome": 0,
  "Africa/Luanda": 2,
  "Africa/Lubumbashi": 3,
  "Africa/Lusaka": 3,
  "Africa/Malabo": 2,
  "Africa/Maputo": 3,
  "Africa/Maseru": 3,
  "Africa/Mbabane": 3,
  "Africa/Mogadishu": 1,
  "Africa/Monrovia": 0,
  "Africa/Nairobi": 1,
  "Africa/Ndjamena": 2,
  "Africa/Niamey": 2,
  "Africa/Nouakchott": 0,
  "Africa/Ouagadougou": 0,
  "Africa/Porto-Novo": 2,
  "Africa/Sao_Tome": 0,
  "Africa/Tripoli": 3,
  "Africa/Tunis": 2,
  "Africa/Windhoek": 3,
  "America/Adak": 8,
  "America/Anchorage": 9,
  "America/Anguilla": 10,
  "America/Antigua": 10,
  "America/Araguaina": 11,
  "America/Argentina/La_Rioja": 11,
  "America/Argentina/Rio_Gallegos": 11,
  "America/Argentina/Salta": 11,
  "America/Argentina/San_Juan": 11,
  "America/Argentina/San_Luis": 11,
  "America/Argentina/Tucuman": 11,
  "America/Argentina/Ushuaia": 11,
  "America/Aruba": 10,
  "America/Asuncion": 12,
  "America/Bahia": 11,
  "America/Bahia_Banderas": 13,
  "America/Barbados": 10,
  "America/Belem": 11,
  "America/Belize": 14,
  "America/Blanc-Sablon": 10,
  "America/Boa_Vista": 10,
  "America/Bogota": 15,
  "America/Boise": 16,
  "America/Buenos_Aires": 11,
  "America/Cambridge_Bay": 16,
  "America/Campo_Grande": 10,
  "America/Cancun": 15,
  "America/Caracas": 10,
  "America/Catamarca": 11,
  "America/Cayenne": 11,
  "America/Cayman": 15,
  "America/Chicago": 17,
  "America/Chihuahua": 18,
  "America/Ciudad_Juarez": 19,
  "America/Coral_Harbour": 15,
  "America/Cordoba": 11,
  "America/Costa_Rica": 14,
  "America/Coyhaique": 20,
  "America/Creston": 21,
  "America/Cuiaba": 10,
  "America/Curacao": 10,
  "America/Danmarkshavn": 0,
  "America/Dawson": 22,
  "America/Dawson_Creek": 21,
  "America/Denver": 16,
  "America/Detroit": 23,
  "America/Dominica": 10,
  "America/Edmonton": 24,
  "America/Eirunepe": 15,
  "America/El_Salvador": 14,
  "America/Fort_Nelson": 21,
  "America/Fortaleza": 11,
  "America/Glace_Bay": 25,
  "America/Godthab": 26,
  "America/Goose_Bay": 25,
  "America/Grand_Turk": 23,
  "America/Grenada": 10,
  "America/Guadeloupe": 10,
  "America/Guatemala": 14,
  "America/Guayaquil": 15,
  "America/Guyana": 10,
  "America/Halifax": 25,
  "America/Havana": 27,
  "America/Hermosillo": 21,
  "America/Indiana/Knox": 17,
  "America/Indiana/Marengo": 23,
  "America/Indiana/Petersburg": 23,
  "America/Indiana/Tell_City": 17,
  "America/Indiana/Vevay": 23,
  "America/Indiana/Vincennes": 23,
  "America/Indiana/Winamac": 23,
  "America/Indianapolis": 23,
  "America/Inuvik": 24,
  "America/Iqaluit": 23,
  "America/Jamaica": 15,
  "America/Jujuy": 11,
  "America/Juneau": 9,
  "America/Kentucky/Monticello": 23,
  "America/Kralendijk": 10,
  "America/La_Paz": 10,
  "America/Lima": 15,
  "America/Los_Angeles": 28,
  "America/Louisville": 23,
  "America/Lower_Princes": 10,
  "America/Maceio": 11,
  "America/Managua": 14,
  "America/Manaus": 10,
  "America/Marigot": 10,
  "America/Martinique": 10,
  "America/Matamoros": 17,
  "America/Mazatlan": 29,
  "America/Mendoza": 11,
  "America/Menominee": 17,
  "America/Merida": 13,
  "America/Metlakatla": 9,
  "America/Mexico_City": 13,
  "America/Miquelon": 30,
  "America/Moncton": 25,
  "America/Monterrey": 13,
  "America/Montevideo": 11,
  "America/Montserrat": 10,
  "America/Nassau": 23,
  "America/New_York": 23,
  "America/Nome": 9,
  "America/Noronha": 31,
  "America/North_Dakota/Beulah": 17,
  "America/North_Dakota/Center": 17,
  "America/North_Dakota/New_Salem": 17,
  "America/Nuuk": 26,
  "America/Ojinaga": 32,
  "America/Panama": 15,
  "America/Paramaribo": 11,
  "America/Phoenix": 21,
  "America/Port-au-Prince": 23,
  "America/Port_of_Spain": 10,
  "America/Porto_Velho": 10,
  "America/Puerto_Rico": 10,
  "America/Punta_Arenas": 11,
  "America/Rankin_Inlet": 17,
  "America/Recife": 11,
  "America/Regina": 14,
  "America/Resolute": 17,
  "America/Rio_Branco": 15,
  "America/Santarem": 11,
  "America/Santiago": 33,
  "America/Santo_Domingo": 10,
  "America/Sao_Paulo": 11,
  "America/Scoresbysund": 34,
  "America/Sitka": 9,
  "America/St_Barthelemy": 10,
  "America/St_Johns": 35,
  "America/St_Kitts": 10,
  "America/St_Lucia": 10,
  "America/St_Thomas": 10,
  "America/St_Vincent": 10,
  "America/Swift_Current": 14,
  "America/Tegucigalpa": 14,
  "America/Thule": 25,
  "America/Tijuana": 28,
  "America/Toronto": 23,
  "America/Tortola": 10,
  "America/Vancouver": 36,
  "America/Whitehorse": 22,
  "America/Winnipeg": 37,
  "America/Yakutat": 9,
  "Antarctica/Casey": 38,
  "Antarctica/Davis": 39,
  "Antarctica/DumontDUrville": 40,
  "Antarctica/Macquarie": 41,
  "Antarctica/Mawson": 42,
  "Antarctica/McMurdo": 43,
  "Antarctica/Palmer": 11,
  "Antarctica/Rothera": 11,
  "Antarctica/Syowa": 1,
  "Antarctica/Troll": 44,
  "Antarctica/Vostok": 45,
  "Arctic/Longyearbyen": 6,
  "Asia/Aden": 1,
  "Asia/Almaty": 46,
  "Asia/Amman": 47,
  "Asia/Anadyr": 48,
  "Asia/Aqtau": 42,
  "Asia/Aqtobe": 42,
  "Asia/Ashgabat": 42,
  "Asia/Atyrau": 42,
  "Asia/Baghdad": 1,
  "Asia/Bahrain": 1,
  "Asia/Baku": 49,
  "Asia/Bangkok": 39,
  "Asia/Barnaul": 39,
  "Asia/Beirut": 50,
  "Asia/Bishkek": 51,
  "Asia/Brunei": 52,
  "Asia/Calcutta": 53,
  "Asia/Chita": 54,
  "Asia/Colombo": 53,
  "Asia/Damascus": 55,
  "Asia/Dhaka": 51,
  "Asia/Dili": 54,
  "Asia/Dubai": 49,
  "Asia/Dushanbe": 42,
  "Asia/Famagusta": 56,
  "Asia/Gaza": 57,
  "Asia/Hebron": 57,
  "Asia/Hong_Kong": 52,
  "Asia/Hovd": 39,
  "Asia/Irkutsk": 52,
  "Asia/Jakarta": 39,
  "Asia/Jayapura": 54,
  "Asia/Jerusalem": 58,
  "Asia/Kabul": 59,
  "Asia/Kamchatka": 48,
  "Asia/Karachi": 42,
  "Asia/Kathmandu": 60,
  "Asia/Katmandu": 60,
  "Asia/Khandyga": 54,
  "Asia/Kolkata": 53,
  "Asia/Krasnoyarsk": 39,
  "Asia/Kuala_Lumpur": 52,
  "Asia/Kuching": 52,
  "Asia/Kuwait": 1,
  "Asia/Macau": 52,
  "Asia/Magadan": 61,
  "Asia/Makassar": 52,
  "Asia/Manila": 52,
  "Asia/Muscat": 49,
  "Asia/Nicosia": 56,
  "Asia/Novokuznetsk": 39,
  "Asia/Novosibirsk": 39,
  "Asia/Omsk": 51,
  "Asia/Oral": 42,
  "Asia/Phnom_Penh": 39,
  "Asia/Pontianak": 39,
  "Asia/Pyongyang": 54,
  "Asia/Qatar": 1,
  "Asia/Qostanay": 46,
  "Asia/Qyzylorda": 42,
  "Asia/Rangoon": 62,
  "Asia/Riyadh": 1,
  "Asia/Saigon": 39,
  "Asia/Sakhalin": 61,
  "Asia/Samarkand": 42,
  "Asia/Seoul": 54,
  "Asia/Shanghai": 52,
  "Asia/Singapore": 52,
  "Asia/Srednekolymsk": 61,
  "Asia/Taipei": 52,
  "Asia/Tashkent": 42,
  "Asia/Tbilisi": 49,
  "Asia/Tehran": 63,
  "Asia/Thimphu": 51,
  "Asia/Tokyo": 54,
  "Asia/Tomsk": 39,
  "Asia/Ulaanbaatar": 52,
  "Asia/Urumqi": 51,
  "Asia/Ust-Nera": 40,
  "Asia/Vientiane": 39,
  "Asia/Vladivostok": 40,
  "Asia/Yakutsk": 54,
  "Asia/Yekaterinburg": 42,
  "Asia/Yerevan": 49,
  "Atlantic/Azores": 64,
  "Atlantic/Bermuda": 25,
  "Atlantic/Canary": 65,
  "Atlantic/Cape_Verde": 66,
  "Atlantic/Faeroe": 65,
  "Atlantic/Madeira": 65,
  "Atlantic/Reykjavik": 0,
  "Atlantic/South_Georgia": 31,
  "Atlantic/St_Helena": 0,
  "Atlantic/Stanley": 11,
  "Australia/Adelaide": 67,
  "Australia/Brisbane": 40,
  "Australia/Broken_Hill": 67,
  "Australia/Darwin": 68,
  "Australia/Eucla": 69,
  "Australia/Hobart": 41,
  "Australia/Lindeman": 40,
  "Australia/Lord_Howe": 70,
  "Australia/Melbourne": 41,
  "Australia/Perth": 52,
  "Australia/Sydney": 41,
  "Etc/GMT": 0,
  "Etc/UTC": 0,
  "Europe/Amsterdam": 6,
  "Europe/Andorra": 6,
  "Europe/Astrakhan": 49,
  "Europe/Athens": 56,
  "Europe/Belgrade": 6,
  "Europe/Berlin": 6,
  "Europe/Bratislava": 6,
  "Europe/Brussels": 6,
  "Europe/Bucharest": 56,
  "Europe/Budapest": 6,
  "Europe/Busingen": 6,
  "Europe/Chisinau": 71,
  "Europe/Copenhagen": 6,
  "Europe/Dublin": 65,
  "Europe/Gibraltar": 6,
  "Europe/Guernsey": 65,
  "Europe/Helsinki": 56,
  "Europe/Isle_of_Man": 65,
  "Europe/Istanbul": 1,
  "Europe/Jersey": 65,
  "Europe/Kaliningrad": 3,
  "Europe/Kiev": 56,
  "Europe/Kirov": 1,
  "Europe/Kyiv": 56,
  "Europe/Lisbon": 65,
  "Europe/Ljubljana": 6,
  "Europe/London": 65,
  "Europe/Luxembourg": 6,
  "Europe/Madrid": 6,
  "Europe/Malta": 6,
  "Europe/Mariehamn": 56,
  "Europe/Minsk": 1,
  "Europe/Monaco": 6,
  "Europe/Moscow": 1,
  "Europe/Oslo": 6,
  "Europe/Paris": 6,
  "Europe/Podgorica": 6,
  "Europe/Prague": 6,
  "Europe/Riga": 56,
  "Europe/Rome": 6,
  "Europe/Samara": 49,
  "Europe/San_Marino": 6,
  "Europe/Sarajevo": 6,
  "Europe/Saratov": 49,
  "Europe/Simferopol": 1,
  "Europe/Skopje": 6,
  "Europe/Sofia": 56,
  "Europe/Stockholm": 6,
  "Europe/Tallinn": 56,
  "Europe/Tirane": 6,
  "Europe/Ulyanovsk": 49,
  "Europe/Vaduz": 6,
  "Europe/Vatican": 6,
  "Europe/Vienna": 6,
  "Europe/Vilnius": 56,
  "Europe/Volgograd": 72,
  "Europe/Warsaw": 6,
  "Europe/Zagreb": 6,
  "Europe/Zurich": 6,
  "GMT": 0,
  "Indian/Antananarivo": 1,
  "Indian/Chagos": 51,
  "Indian/Christmas": 39,
  "Indian/Cocos": 62,
  "Indian/Comoro": 1,
  "Indian/Kerguelen": 42,
  "Indian/Mahe": 49,
  "Indian/Maldives": 42,
  "Indian/Mauritius": 49,
  "Indian/Mayotte": 1,
  "Indian/Reunion": 49,
  "Pacific/Apia": 73,
  "Pacific/Auckland": 43,
  "Pacific/Bougainville": 61,
  "Pacific/Chatham": 74,
  "Pacific/Easter": 75,
  "Pacific/Efate": 61,
  "Pacific/Enderbury": 76,
  "Pacific/Fakaofo": 76,
  "Pacific/Fiji": 77,
  "Pacific/Funafuti": 48,
  "Pacific/Galapagos": 14,
  "Pacific/Gambier": 78,
  "Pacific/Guadalcanal": 61,
  "Pacific/Guam": 40,
  "Pacific/Honolulu": 79,
  "Pacific/Kiritimati": 80,
  "Pacific/Kosrae": 61,
  "Pacific/Kwajalein": 48,
  "Pacific/Majuro": 48,
  "Pacific/Marquesas": 81,
  "Pacific/Midway": 82,
  "Pacific/Nauru": 48,
  "Pacific/Niue": 82,
  "Pacific/Norfolk": 83,
  "Pacific/Noumea": 61,
  "Pacific/Pago_Pago": 82,
  "Pacific/Palau": 54,
  "Pacific/Pitcairn": 84,
  "Pacific/Ponape": 61,
  "Pacific/Port_Moresby": 40,
  "Pacific/Rarotonga": 79,
  "Pacific/Saipan": 40,
  "Pacific/Tahiti": 79,
  "Pacific/Tarawa": 48,
  "Pacific/Tongatapu": 76,
  "Pacific/Truk": 40,
  "Pacific/Wake": 48,
  "Pacific/Wallis": 48,
  "UTC": 0
}
const timelines = [
  [26297280,0],
  [26297280,180],
  [26297280,60],
  [26297280,120],
  [26297280,120,28043880,180,28305900,120,28568040,180,28840140,120,29092200,180,29364300,120,29616360,180,29888460,120,30150600,180,30412620,120,30674760,180,30936780,120,31198920,180,31460940,120,31723080,180,31995180,120,32247240,180,32519340,120,32781480,180,33043500,120,33305640,180,33567660,120,33829800,180,34091820,120,34353960,180,34615980,120,34878120,180,35150220,120,35402280,180,35674380,120,35936520,180,36198540,120,36460680,180,36722700,120,36984840,180,37246860,120],
  [26297280,60,26454360,0,26514840,60,26968440,0,27018840,60,27472440,0,27532920,60,27986520,0,28036920,60,28500600,0,28551000,60,29004600,0,29065080,60,29518680,0,29569080,60,29831100,0],
  [26297280,60,26424060,120,26726460,60,26948220,120,27260700,60,27472380,120,27784860,60,27996540,120,28309020,60,28530780,120,28833180,60,29054940,120,29357340,60,29579100,120,29881500,60,30103260,120,30415740,60,30627420,120,30939900,60,31151580,120,31464060,60,31685820,120,31988220,60,32209980,120,32512380,60,32734140,120,33046620,60,33258300,120,33570780,60,33782460,120,34094940,60,34306620,120,34619100,60,34840860,120,35143260,60,35365020,120,35667420,60,35889180,120,36201660,60,36413340,120,36725820,60,36937500,120,37249980,60],
  [26297280,180,26868780,120],
  [26297280,-600,26394480,-540,26737140,-600,26928720,-540,27271380,-600,27452880,-540,27795540,-600,27977040,-540,28319700,-600,28501200,-540,28843860,-600,29025360,-540,29368020,-600,29549520,-540,29892180,-600,30083760,-540,30426420,-600,30607920,-540,30950580,-600,31132080,-540,31474740,-600,31656240,-540,31998900,-600,32180400,-540,32523060,-600,32714640,-540,33057300,-600,33238800,-540,33581460,-600,33762960,-540,34105620,-600,34287120,-540,34629780,-600,34811280,-540,35153940,-600,35335440,-540,35678100,-600,35869680,-540,36212340,-600,36393840,-540,36736500,-600,36918000,-540,37260660,-600],
  [26297280,-540,26394420,-480,26737080,-540,26928660,-480,27271320,-540,27452820,-480,27795480,-540,27976980,-480,28319640,-540,28501140,-480,28843800,-540,29025300,-480,29367960,-540,29549460,-480,29892120,-540,30083700,-480,30426360,-540,30607860,-480,30950520,-540,31132020,-480,31474680,-540,31656180,-480,31998840,-540,32180340,-480,32523000,-540,32714580,-480,33057240,-540,33238740,-480,33581400,-540,33762900,-480,34105560,-540,34287060,-480,34629720,-540,34811220,-480,35153880,-540,35335380,-480,35678040,-540,35869620,-480,36212280,-540,36393780,-480,36736440,-540,36917940,-480,37260600,-540],
  [26297280,-240],
  [26297280,-180],
  [26297280,-180,26414100,-240,26696400,-180,26948340,-240,27220560,-180,27472500,-240,27744720,-180,27996660,-240,28268880,-180,28520820,-240,28803120,-180],
  [26297280,-360,26434560,-300,26726820,-360,26958720,-300,27261060,-360,27482880,-300,27785220,-360],
  [26297280,-360],
  [26297280,-300],
  [26297280,-420,26394300,-360,26736960,-420,26928540,-360,27271200,-420,27452700,-360,27795360,-420,27976860,-360,28319520,-420,28501020,-360,28843680,-420,29025180,-360,29367840,-420,29549340,-360,29892000,-420,30083580,-360,30426240,-420,30607740,-360,30950400,-420,31131900,-360,31474560,-420,31656060,-360,31998720,-420,32180220,-360,32522880,-420,32714460,-360,33057120,-420,33238620,-360,33581280,-420,33762780,-360,34105440,-420,34286940,-360,34629600,-420,34811100,-360,35153760,-420,35335260,-360,35677920,-420,35869500,-360,36212160,-420,36393660,-360,36736320,-420,36917820,-360,37260480,-420],
  [26297280,-360,26394240,-300,26736900,-360,26928480,-300,27271140,-360,27452640,-300,27795300,-360,27976800,-300,28319460,-360,28500960,-300,28843620,-360,29025120,-300,29367780,-360,29549280,-300,29891940,-360,30083520,-300,30426180,-360,30607680,-300,30950340,-360,31131840,-300,31474500,-360,31656000,-300,31998660,-360,32180160,-300,32522820,-360,32714400,-300,33057060,-360,33238560,-300,33581220,-360,33762720,-300,34105380,-360,34286880,-300,34629540,-360,34811040,-300,35153700,-360,35335200,-300,35677860,-360,35869440,-300,36212100,-360,36393600,-300,36736260,-360,36917760,-300,37260420,-360],
  [26297280,-420,26434620,-360,26726880,-420,26958780,-360,27261120,-420,27482940,-360],
  [26297280,-420,26394300,-360,26736960,-420,26928540,-360,27271200,-420,27452700,-360,27829800,-420,27976860,-360,28319520,-420,28501020,-360,28843680,-420,29025180,-360,29367840,-420,29549340,-360,29892000,-420,30083580,-360,30426240,-420,30607740,-360,30950400,-420,31131900,-360,31474560,-420,31656060,-360,31998720,-420,32180220,-360,32522880,-420,32714460,-360,33057120,-420,33238620,-360,33581280,-420,33762780,-360,34105440,-420,34286940,-360,34629600,-420,34811100,-360,35153760,-420,35335260,-360,35677920,-420,35869500,-360,36212160,-420,36393660,-360,36736320,-420,36917820,-360,37260480,-420],
  [26297280,-180,26434260,-240,26656080,-180,26958420,-240,27180240,-180,27482580,-240,27714480,-180,28006740,-240,28228560,-180,28540980,-240,28762800,-180],
  [26297280,-420],
  [26297280,-480,26394360,-420],
  [26297280,-300,26394180,-240,26736840,-300,26928420,-240,27271080,-300,27452580,-240,27795240,-300,27976740,-240,28319400,-300,28500900,-240,28843560,-300,29025060,-240,29367720,-300,29549220,-240,29891880,-300,30083460,-240,30426120,-300,30607620,-240,30950280,-300,31131780,-240,31474440,-300,31655940,-240,31998600,-300,32180100,-240,32522760,-300,32714340,-240,33057000,-300,33238500,-240,33581160,-300,33762660,-240,34105320,-300,34286820,-240,34629480,-300,34810980,-240,35153640,-300,35335140,-240,35677800,-300,35869380,-240,36212040,-300,36393540,-240,36736200,-300,36917700,-240,37260360,-300],
  [26297280,-420,26394300,-360,26736960,-420,26928540,-360,27271200,-420,27452700,-360,27795360,-420,27976860,-360,28319520,-420,28501020,-360,28843680,-420,29025180,-360,29367840,-420,29549340,-360],
  [26297280,-240,26394120,-180,26736780,-240,26928360,-180,27271020,-240,27452520,-180,27795180,-240,27976680,-180,28319340,-240,28500840,-180,28843500,-240,29025000,-180,29367660,-240,29549160,-180,29891820,-240,30083400,-180,30426060,-240,30607560,-180,30950220,-240,31131720,-180,31474380,-240,31655880,-180,31998540,-240,32180040,-180,32522700,-240,32714280,-180,33056940,-240,33238440,-180,33581100,-240,33762600,-180,34105260,-240,34286760,-180,34629420,-240,34810920,-180,35153580,-240,35335080,-180,35677740,-240,35869320,-180,36211980,-240,36393480,-180,36736140,-240,36917640,-180,37260300,-240],
  [26297280,-180,26424060,-120,26726460,-180,26948220,-120,27260700,-180,27472380,-120,27784860,-180,27996540,-120,28530780,-60,28833180,-120,29054940,-60,29357340,-120,29579100,-60,29881500,-120,30103260,-60,30415740,-120,30627420,-60,30939900,-120,31151580,-60,31464060,-120,31685820,-60,31988220,-120,32209980,-60,32512380,-120,32734140,-60,33046620,-120,33258300,-60,33570780,-120,33782460,-60,34094940,-120,34306620,-60,34619100,-120,34840860,-60,35143260,-120,35365020,-60,35667420,-120,35889180,-60,36201660,-120,36413340,-60,36725820,-120,36937500,-60,37249980,-120],
  [26297280,-300,26394060,-240,26736780,-300,26928300,-240,27271020,-300,27452460,-240,27795180,-300,27976620,-240,28319340,-300,28500780,-240,28843500,-300,29024940,-240,29367660,-300,29549100,-240,29891820,-300,30083340,-240,30426060,-300,30607500,-240,30950220,-300,31131660,-240,31474380,-300,31655820,-240,31998540,-300,32179980,-240,32522700,-300,32714220,-240,33056940,-300,33238380,-240,33581100,-300,33762540,-240,34105260,-300,34286700,-240,34629420,-300,34810860,-240,35153580,-300,35335020,-240,35677740,-300,35869260,-240,36211980,-300,36393420,-240,36736140,-300,36917580,-240,37260300,-300],
  [26297280,-480,26394360,-420,26737020,-480,26928600,-420,27271260,-480,27452760,-420,27795420,-480,27976920,-420,28319580,-480,28501080,-420,28843740,-480,29025240,-420,29367900,-480,29549400,-420,29892060,-480,30083640,-420,30426300,-480,30607800,-420,30950460,-480,31131960,-420,31474620,-480,31656120,-420,31998780,-480,32180280,-420,32522940,-480,32714520,-420,33057180,-480,33238680,-420,33581340,-480,33762840,-420,34105500,-480,34287000,-420,34629660,-480,34811160,-420,35153820,-480,35335320,-420,35677980,-480,35869560,-420,36212220,-480,36393720,-420,36736380,-480,36917880,-420,37260540,-480],
  [26297280,-420,26434620,-360,26726880,-420,26958780,-360,27261120,-420,27482940,-360,27785280,-420],
  [26297280,-180,26394060,-120,26736720,-180,26928300,-120,27270960,-180,27452460,-120,27795120,-180,27976620,-120,28319280,-180,28500780,-120,28843440,-180,29024940,-120,29367600,-180,29549100,-120,29891760,-180,30083340,-120,30426000,-180,30607500,-120,30950160,-180,31131660,-120,31474320,-180,31655820,-120,31998480,-180,32179980,-120,32522640,-180,32714220,-120,33056880,-180,33238380,-120,33581040,-180,33762540,-120,34105200,-180,34286700,-120,34629360,-180,34810860,-120,35153520,-180,35335020,-120,35677680,-180,35869260,-120,36211920,-180,36393420,-120,36736080,-180,36917580,-120,37260240,-180],
  [26297280,-120],
  [26297280,-420,26394300,-360,26736960,-420,26928540,-360,27271200,-420,27452700,-360,27976800,-300,28319460,-360,28500960,-300,28843620,-360,29025120,-300,29367780,-360,29549280,-300,29891940,-360,30083520,-300,30426180,-360,30607680,-300,30950340,-360,31131840,-300,31474500,-360,31656000,-300,31998660,-360,32180160,-300,32522820,-360,32714400,-300,33057060,-360,33238560,-300,33581220,-360,33762720,-300,34105380,-360,34286880,-300,34629540,-360,34811040,-300,35153700,-360,35335200,-300,35677860,-360,35869440,-300,36212100,-360,36393600,-300,36736260,-360,36917760,-300,37260420,-360],
  [26297280,-180,26434260,-240,26656080,-180,26958420,-240,27180240,-180,27482580,-240,27714480,-180,28006740,-240,28228560,-180,28540980,-240,28762800,-180,29065140,-240,29286960,-180,29589300,-240,29811120,-180,30113460,-240,30335280,-180,30637620,-240,30859440,-180,31171860,-240,31383600,-180,31696020,-240,31917840,-180,32220180,-240,32442000,-180,32744340,-240,32966160,-180,33268500,-240,33490320,-180,33792660,-240,34014480,-180,34326900,-240,34538640,-180,34851060,-240,35072880,-180,35375220,-240,35597040,-180,35899380,-240,36121200,-180,36423540,-240,36645360,-180,36957780,-240,37169520,-180],
  [26297280,-60,26424060,0,26726460,-60,26948220,0,27260700,-60,27472380,0,27784860,-60,27996540,0,28309020,-60,28833180,-120,29054940,-60,29357340,-120,29579100,-60,29881500,-120,30103260,-60,30415740,-120,30627420,-60,30939900,-120,31151580,-60,31464060,-120,31685820,-60,31988220,-120,32209980,-60,32512380,-120,32734140,-60,33046620,-120,33258300,-60,33570780,-120,33782460,-60,34094940,-120,34306620,-60,34619100,-120,34840860,-60,35143260,-120,35365020,-60,35667420,-120,35889180,-60,36201660,-120,36413340,-60,36725820,-120,36937500,-60,37249980,-120],
  [26297280,-210,26394090,-150,26736750,-210,26928330,-150,27270990,-210,27452490,-150,27795150,-210,27976650,-150,28319310,-210,28500810,-150,28843470,-210,29024970,-150,29367630,-210,29549130,-150,29891790,-210,30083370,-150,30426030,-210,30607530,-150,30950190,-210,31131690,-150,31474350,-210,31655850,-150,31998510,-210,32180010,-150,32522670,-210,32714250,-150,33056910,-210,33238410,-150,33581070,-210,33762570,-150,34105230,-210,34286730,-150,34629390,-210,34810890,-150,35153550,-210,35335050,-150,35677710,-210,35869290,-150,36211950,-210,36393450,-150,36736110,-210,36917610,-150,37260270,-210],
  [26297280,-480,26394360,-420,26737020,-480,26928600,-420,27271260,-480,27452760,-420,27795420,-480,27976920,-420,28319580,-480,28501080,-420,28843740,-480,29025240,-420,29367900,-480,29549400,-420],
  [26297280,-360,26394240,-300,26736900,-360,26928480,-300,27271140,-360,27452640,-300,27795300,-360,27976800,-300,28319460,-360,28500960,-300,28843620,-360,29025120,-300,29367780,-360,29549280,-300],
  [26297280,660,26393280,480,26695681,660,26927340,480,27219841,660,27451500,480,27744001,660,27971520,480],
  [26297280,420],
  [26297280,600],
  [26297280,660,26433600,600,26695680,660,26957760,600,27219840,660,27481920,600,27744000,660,28006080,600,28268160,660,28540320,600,28802400,660,29064480,600,29326560,660,29588640,600,29850720,660,30112800,600,30374880,660,30636960,600,30899040,660,31161120,600,31433280,660,31695360,600,31957440,660,32219520,600,32481600,660,32743680,600,33005760,660,33267840,600,33529920,660,33792000,600,34054080,660,34316160,600,34588320,660,34850400,600,35112480,660,35374560,600,35636640,660,35898720,600,36160800,660,36422880,600,36684960,660,36947040,600,37219200,660],
  [26297280,300],
  [26297280,780,26433480,720,26685480,780,26957640,720,27209640,780,27481800,720,27733800,780,28005960,720,28257960,780,28540200,720,28792200,780,29064360,720,29316360,780,29588520,720,29840520,780,30112680,720,30364680,780,30636840,720,30888840,780,31161000,720,31423080,780,31695240,720,31947240,780,32219400,720,32471400,780,32743560,720,32995560,780,33267720,720,33519720,780,33791880,720,34043880,780,34316040,720,34578120,780,34850280,720,35102280,780,35374440,720,35626440,780,35898600,720,36150600,780,36422760,720,36674760,780,36946920,720,37209000,780],
  [26297280,0,26424060,120,26726460,0,26948220,120,27260700,0,27472380,120,27784860,0,27996540,120,28309020,0,28530780,120,28833180,0,29054940,120,29357340,0,29579100,120,29881500,0,30103260,120,30415740,0,30627420,120,30939900,0,31151580,120,31464060,0,31685820,120,31988220,0,32209980,120,32512380,0,32734140,120,33046620,0,33258300,120,33570780,0,33782460,120,34094940,0,34306620,120,34619100,0,34840860,120,35143260,0,35365020,120,35667420,0,35889180,120,36201660,0,36413340,120,36725820,0,36937500,120,37249980,0],
  [26297280,420,28380660,300],
  [26297280,360,28487160,300],
  [26297280,120,26421000,180,26733480,120,26945160,180,27257640,120,27429000,180],
  [26297280,720],
  [26297280,240],
  [26297280,120,26423880,180,26726220,120,26948040,180,27260460,120,27472200,180,27784620,120,27996360,180,28308780,120,28530600,180,28832940,120,29054760,180,29357100,120,29578920,180,29881260,120,30103080,180,30415500,120,30627240,180,30939660,120,31151400,180,31463820,120,31685640,180,31987980,120,32209800,180,32512140,120,32733960,180,33046380,120,33258120,180,33570540,120,33782280,180,34094700,120,34306440,180,34618860,120,34840680,180,35143020,120,35364840,180,35667180,120,35889000,180,36201420,120,36413160,180,36725580,120,36937320,180,37249740,120],
  [26297280,360],
  [26297280,480],
  [26297280,330],
  [26297280,540],
  [26297280,120,26421000,180,26733420,120,26945160,180,27257580,120,27469320,180],
  [26297280,120,26424060,180,26726460,120,26948220,180,27260700,120,27472380,180,27784860,120,27996540,180,28309020,120,28530780,180,28833180,120,29054940,180,29357340,120,29579100,180,29881500,120,30103260,180,30415740,120,30627420,180,30939900,120,31151580,180,31464060,120,31685820,180,31988220,120,32209980,180,32512380,120,32734140,180,33046620,120,33258300,180,33570780,120,33782460,180,34094940,120,34306620,180,34619100,120,34840860,180,35143260,120,35365020,180,35667420,120,35889180,180,36201660,120,36413340,180,36725820,120,36937500,180,37249980,120],
  [26297280,120,26422440,180,26724840,120,26946600,180,27257640,120,27472200,180,27783300,120,28045440,180,28307460,120,28559520,180,28831620,120,29073600,180,29355780,120,29577600,180,29879940,120,30101760,180,30414180,120,30625920,180,30938340,120,31150080,180,31462500,120,31684320,180,31986660,120,32208480,180,32510820,120,32732640,180,33045060,120,33256800,180,33569220,120,33780960,180,34093380,120,34305120,180,34617540,120,34839360,180,35131620,120,35363520,180,35645700,120,35887680,180,36149700,120,36411840,180,36663780,120,36936000,180,37167780,120,37238400,180,37248420,120],
  [26297280,120,26421120,180,26726340,120,26945280,180,27260580,120,27469440,180,27784740,120,27993600,180,28308900,120,28527840,180,28833060,120,29052000,180,29357220,120,29576160,180,29881380,120,30100320,180,30415620,120,30624480,180,30939780,120,31148640,180,31463940,120,31682880,180,31988100,120,32207040,180,32512260,120,32731200,180,33046500,120,33255360,180,33570660,120,33779520,180,34094820,120,34303680,180,34618980,120,34837920,180,35143140,120,35362080,180,35667300,120,35886240,180,36201540,120,36410400,180,36725700,120,36934560,180,37249860,120],
  [26297280,270],
  [26297280,345],
  [26297280,660],
  [26297280,390],
  [26297280,210,26412270,270,26677170,210,26939310,270,27204210,210,27464910,270,27729810,210],
  [26297280,-60,26424060,0,26726460,-60,26948220,0,27260700,-60,27472380,0,27784860,-60,27996540,0,28309020,-60,28530780,0,28833180,-60,29054940,0,29357340,-60,29579100,0,29881500,-60,30103260,0,30415740,-60,30627420,0,30939900,-60,31151580,0,31464060,-60,31685820,0,31988220,-60,32209980,0,32512380,-60,32734140,0,33046620,-60,33258300,0,33570780,-60,33782460,0,34094940,-60,34306620,0,34619100,-60,34840860,0,35143260,-60,35365020,0,35667420,-60,35889180,0,36201660,-60,36413340,0,36725820,-60,36937500,0,37249980,-60],
  [26297280,0,26424060,60,26726460,0,26948220,60,27260700,0,27472380,60,27784860,0,27996540,60,28309020,0,28530780,60,28833180,0,29054940,60,29357340,0,29579100,60,29881500,0,30103260,60,30415740,0,30627420,60,30939900,0,31151580,60,31464060,0,31685820,60,31988220,0,32209980,60,32512380,0,32734140,60,33046620,0,33258300,60,33570780,0,33782460,60,34094940,0,34306620,60,34619100,0,34840860,60,35143260,0,35365020,60,35667420,0,35889180,60,36201660,0,36413340,60,36725820,0,36937500,60,37249980,0],
  [26297280,-60],
  [26297280,630,26433630,570,26695710,630,26957790,570,27219870,630,27481950,570,27744030,630,28006110,570,28268190,630,28540350,570,28802430,630,29064510,570,29326590,630,29588670,570,29850750,630,30112830,570,30374910,630,30636990,570,30899070,630,31161150,570,31433310,630,31695390,570,31957470,630,32219550,570,32481630,630,32743710,570,33005790,630,33267870,570,33529950,630,33792030,570,34054110,630,34316190,570,34588350,630,34850430,570,35112510,630,35374590,570,35636670,630,35898750,570,36160830,630,36422910,570,36684990,630,36947070,570,37219230,630],
  [26297280,570],
  [26297280,525],
  [26297280,660,26433540,630,26695650,660,26957700,630,27219810,660,27481860,630,27743970,660,28006020,630,28268130,660,28540260,630,28802370,660,29064420,630,29326530,660,29588580,630,29850690,660,30112740,630,30374850,660,30636900,630,30899010,660,31161060,630,31433250,660,31695300,630,31957410,660,32219460,630,32481570,660,32743620,630,33005730,660,33267780,630,33529890,660,33791940,630,34054050,660,34316100,630,34588290,660,34850340,630,35112450,660,35374500,630,35636610,660,35898660,630,36160770,660,36422820,630,36684930,660,36946980,630,37219170,660],
  [26297280,120,26424000,180,26726400,120,26948160,180,27260640,120,27472380,180,27784860,120,27996540,180,28309020,120,28530780,180,28833180,120,29054940,180,29357340,120,29579100,180,29881500,120,30103260,180,30415740,120,30627420,180,30939900,120,31151580,180,31464060,120,31685820,180,31988220,120,32209980,180,32512380,120,32734140,180,33046620,120,33258300,180,33570780,120,33782460,180,34094940,120,34306620,180,34619100,120,34840860,180,35143260,120,35365020,180,35667420,120,35889180,180,36201660,120,36413340,180,36725820,120,36937500,180,37249980,120],
  [26297280,240,26817000,180],
  [26297280,840,26433480,780,26685480,840,26957640,780],
  [26297280,825,26433480,765,26685480,825,26957640,765,27209640,825,27481800,765,27733800,825,28005960,765,28257960,825,28540200,765,28792200,825,29064360,765,29316360,825,29588520,765,29840520,825,30112680,765,30364680,825,30636840,765,30888840,825,31161000,765,31423080,825,31695240,765,31947240,825,32219400,765,32471400,825,32743560,765,32995560,825,33267720,765,33519720,825,33791880,765,34043880,825,34316040,765,34578120,825,34850280,765,35102280,825,35374440,765,35626440,825,35898600,765,36150600,825,36422760,765,36674760,825,36946920,765,37209000,825],
  [26297280,-300,26434260,-360,26656080,-300,26958420,-360,27180240,-300,27482580,-360,27714480,-300,28006740,-360,28228560,-300,28540980,-360,28762800,-300,29065140,-360,29286960,-300,29589300,-360,29811120,-300,30113460,-360,30335280,-300,30637620,-360,30859440,-300,31171860,-360,31383600,-300,31696020,-360,31917840,-300,32220180,-360,32442000,-300,32744340,-360,32966160,-300,33268500,-360,33490320,-300,33792660,-360,34014480,-300,34326900,-360,34538640,-300,34851060,-360,35072880,-300,35375220,-360,35597040,-300,35899380,-360,36121200,-300,36423540,-360,36645360,-300,36957780,-360,37169520,-300],
  [26297280,780],
  [26297280,780,26312520,720,26806440,780,26846760,720],
  [26297280,-540],
  [26297280,-600],
  [26297280,840],
  [26297280,-570],
  [26297280,-660],
  [26297280,720,26433540,660,26695620,720,26957700,660,27219780,720,27481860,660,27743940,720,28006020,660,28268100,720,28540260,660,28802340,720,29064420,660,29326500,720,29588580,660,29850660,720,30112740,660,30374820,720,30636900,660,30898980,720,31161060,660,31433220,720,31695300,660,31957380,720,32219460,660,32481540,720,32743620,660,33005700,720,33267780,660,33529860,720,33791940,660,34054020,720,34316100,660,34588260,720,34850340,660,35112420,720,35374500,660,35636580,720,35898660,660,36160740,720,36422820,660,36684900,720,36946980,660,37219140,720],
  [26297280,-480]
]
