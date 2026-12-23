// QuickJS has no Intl. Derive bounded offset transitions from the build ICU,
// deduplicate equal timelines, and keep the checked-in runtime self-contained.
import {readFileSync, writeFileSync} from 'node:fs'
const file = new URL('../component/connector/scripts/habits.js', import.meta.url)
const zones = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', 'GMT', 'Etc/UTC', 'Etc/GMT',
  'Asia/Kolkata','Asia/Kathmandu','Europe/Kyiv','America/Nuuk','Australia/Sydney'])
const start = Date.UTC(2020,0,1)/60000
const end = Date.UTC(2041,0,1)/60000
const tables = [], index = {}
for (const zone of [...zones].sort()) {
  const f = new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'longOffset'})
  function offset(t) {
    const s = f.format(t*60000).split('GMT')[1]
    return s ? (s[0] === '-' ? -1 : 1)*(Number(s.slice(1,3))*60+Number(s.slice(4))) : 0
  }
  const values = [start,offset(start)]
  for (let t=start; t<end-1;) {
    const next = Math.min(t+3*1440,end-1)
    if (offset(next) !== values.at(-1)) {
      let left=t, right=next
      while (right-left > 1) {
        const middle = Math.floor((left+right)/2)
        if (offset(middle) === values.at(-1)) left=middle
        else right=middle
      }
      values.push(right,offset(right))
    }
    t=next
  }
  const entry=JSON.stringify(values)
  if (!tables.includes(entry)) tables.push(entry)
  index[zone]=tables.indexOf(entry)
}
const prefix = readFileSync(file,'utf8').split('// Generated offsets')[0]
writeFileSync(file, prefix+'// Generated offsets from Node ICU tzdata '+process.versions.tz+' via tools/zones.mjs\n'+
  'const zoneIndex = '+JSON.stringify(index,null,2)+'\nconst timelines = [\n  '+tables.join(',\n  ')+'\n]\n')
