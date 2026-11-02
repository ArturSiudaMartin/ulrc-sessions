// Browser run of the plan file import, with the CDN libraries served from the same npm versions.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('assert');
const L='libs/node_modules/',map={'xlsx/0.18.5/xlsx.full.min.js':L+'xlsx/dist/xlsx.full.min.js','pdf.js/3.11.174/pdf.min.js':L+'pdfjs-dist/build/pdf.min.js','pdf.js/3.11.174/pdf.worker.min.js':L+'pdfjs-dist/build/pdf.worker.min.js'};
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:390,height:1200}}),errs=[];
p.on('pageerror',e=>errs.push(e.message));
await p.route('https://cdnjs.cloudflare.com/**',r=>{const k=Object.keys(map).find(k=>r.request().url().endsWith(k));return k?r.fulfill({path:map[k],contentType:'text/javascript'}):r.abort();});
await p.setContent('<!doctype html><body>'+fs.readFileSync('ulrc.html','utf8'));
await p.click('#adminbtn');await p.click('text=Add plan');
const pick=async f=>{await p.setInputFiles('#f-pfile',path.resolve('samples',f));await p.waitForFunction(()=>!document.getElementById('f-pmsg').textContent.startsWith('Reading'),null,{timeout:20000});};
const rows=()=>p.$$eval('.blk',els=>els.map(e=>['name','sets','reps'].map(k=>e.querySelector('.x-'+k).value).join('|')));
const msg=()=>p.textContent('#f-pmsg');
const out={};
for (const f of ['gym1.pdf','gym2.pdf','gym3.xlsx','gym4.csv','empty.pdf','broken.pdf']) {
  await p.click('text=Cancel').catch(()=>{});await p.click('text=Add plan');await pick(f);
  out[f]={msg:await msg(),rows:await rows(),name:await p.inputValue('#f-pname')};console.log(f,JSON.stringify(out[f]));}
// typed rows are kept and the file rows are added after them; the typed plan name is not replaced
await p.click('text=Cancel');await p.click('text=Add plan');await p.fill('#f-pname','My plan');await p.fill('.x-name','Dips');await p.fill('.x-sets','3');await p.fill('.x-reps','10');
await pick('gym4.csv');const kept=await rows();console.log('kept',JSON.stringify(kept),await p.inputValue('#f-pname'));
await p.click('text=Save plan');const saved=await p.textContent('#admin');
// several plans in one file
const groups=()=>p.$$eval('.pgrp',gs=>gs.map(g=>({name:g.querySelector('.p-name').value,rows:[...g.querySelectorAll('.blk')].map(e=>['name','sets','reps'].map(k=>e.querySelector('.x-'+k).value).join('|'))})));
const M={};
for (const f of ['both.pdf','lines3.pdf','two.xlsx','two.csv']) {await p.click('text=Cancel').catch(()=>{});await p.click('text=Add plan');
  await p.setInputFiles('#f-pfile',path.resolve('samples',f));await p.waitForSelector('.pgrp',{timeout:20000});M[f]=await groups();console.log(f,JSON.stringify(M[f]));}
// GYM 1 already exists from earlier? warn on duplicates; leave one out; save all
await p.click('text=Cancel');await p.click('text=Add plan');await p.setInputFiles('#f-pfile',path.resolve('samples','lines3.pdf'));await p.waitForSelector('.pgrp');
await p.click('.pgrp >> nth=2 >> text=Leave this plan out');assert.strictEqual((await groups()).length,2);
await p.fill('.pgrp >> nth=0 >> .p-name','');await p.click('text=Save these plans');
const e1=await p.textContent('#f-err');assert.ok(e1.includes('Plan 1')&&e1.includes('name'),e1);
await p.fill('.pgrp >> nth=0 >> .p-name','Legs day');await p.click('.pgrp >> nth=1 >> text=Add exercise');await p.fill('.pgrp >> nth=1 >> .blk >> nth=2 >> .x-name','Dips');
await p.click('text=Save these plans');const adm=await p.textContent('#admin');
assert.ok(adm.includes('Legs day')&&adm.includes('Day 2')&&!adm.includes('Day 3'));assert.ok(!(await p.$('.pgrp')));
// a typed plan is kept as its own plan in the list; duplicate name warning
await p.click('text=Add plan');await p.fill('#f-pname','Extra');await p.fill('.x-name','Shrug');await p.fill('.x-sets','3');await p.fill('.x-reps','12');
await p.setInputFiles('#f-pfile',path.resolve('samples','lines3.pdf'));await p.waitForSelector('.pgrp');
const g2=await groups();assert.deepStrictEqual(g2.map(g=>g.name),['Extra','Day 1','Day 2','Day 3 - Full body']);assert.deepStrictEqual(g2[0].rows,['Shrug|3|12']);
assert.ok((await p.textContent('form')).includes('A plan called Day 2 already exists'));
// leaving every plan out closes the form
for (let i=0;i<4;i++) await p.click('.pgrp >> nth=0 >> text=Leave this plan out');assert.ok(!(await p.$('form')));
// editing an existing plan with a multi-plan file does not split it
await p.click('#admin >> text=Edit >> nth=0');await p.setInputFiles('#f-pfile',path.resolve('samples','two.csv'));
await p.waitForFunction(()=>!document.getElementById('f-pmsg').textContent.startsWith('Reading'));assert.ok((await msg()).includes('use Add plan instead'));
// split by day, with coach's notes
const groupsN=()=>p.$$eval('.pgrp',gs=>gs.map(g=>({name:g.querySelector('.p-name').value,rows:[...g.querySelectorAll('.blk')].map(e=>['name','sets','reps','notes'].map(k=>e.querySelector('.x-'+k).value).join('|'))})));
const D={};
for (const f of ['days.pdf','dayslines.pdf','daycol.xlsx','daysheets.xlsx','real_gym.xlsx']) {await p.click('text=Cancel').catch(()=>{});await p.click('#admin >> text=Add plan');
  await p.setInputFiles('#f-pfile',path.resolve('samples',f));await p.waitForSelector('.pgrp',{timeout:20000});D[f]=await groupsN();console.log(f,JSON.stringify(D[f]));}
await p.click('text=Save these plans');
// members see the note beside the exercise on a weights session
await p.click('#admin >> text=Add session');await p.selectOption('#f-type','weights');await p.selectOption('#f-plan',{label:'Tuesday'});await p.fill('#f-time','18:00');await p.click('text=Save');
await p.click('#adminbtn');const vis=await p.textContent('#list');await p.click('#adminbtn');
console.log('errors',JSON.stringify(errs));await b.close();
assert.deepStrictEqual(out['gym1.pdf'].rows,['Back squat|4|6','Bench press|4|8','Romanian deadlift|3|10','Pull-ups|3|AMRAP']);
assert.strictEqual(out['gym1.pdf'].name,'GYM 1 - Strength');assert.strictEqual(out['gym3.xlsx'].name,'GYM 3');assert.strictEqual(out['gym4.csv'].name,'gym4');
assert.deepStrictEqual(out['gym2.pdf'].rows,['Deadlift|5|5','Bulgarian split squat|3|8-10','Plank|3|30s']);
assert.deepStrictEqual(out['gym3.xlsx'].rows,['Leg press|4|12','Hip thrust|3|10','Calf raise|3|15']);
assert.deepStrictEqual(out['gym4.csv'].rows,['Goblet squat|3|12','Push-up|3|15','Face pull|3|15']);
assert.ok(out['empty.pdf'].msg.startsWith('No exercises'));assert.ok(out['broken.pdf'].msg.startsWith('Could not read'));
assert.deepStrictEqual(kept,['Dips|3|10','Goblet squat|3|12','Push-up|3|15','Face pull|3|15']);assert.ok(saved.includes('My plan'));
assert.deepStrictEqual(M['both.pdf'],[{name:'GYM 1',rows:['Back squat|4|6','Bench press|4|8']},{name:'GYM 2',rows:['Deadlift|5|5','Pull-ups|3|AMRAP','Plank|3|30s']}]);
assert.deepStrictEqual(M['lines3.pdf'],[{name:'Day 1',rows:['Squat|4|8','Lunge|3|10']},{name:'Day 2',rows:['Bench press|4|6','Row|4|8']},{name:'Day 3 - Full body',rows:['Clean|5|3']}]);
assert.deepStrictEqual(M['two.xlsx'],[{name:'GYM 1',rows:['Leg press|4|12','Hip thrust|3|10']},{name:'GYM 2',rows:['Overhead press|4|8','Lat pulldown|3|12']}]);
assert.deepStrictEqual(M['two.csv'],[{name:'GYM 1',rows:['Goblet squat|3|12','Push-up|3|15']},{name:'GYM 2',rows:['Face pull|3|15','Curl|3|12']}]);
assert.deepStrictEqual(D['days.pdf'],[{name:'Tuesday',rows:['Back squat|4|6|Keep chest up','Bench press|4|8|','Pull-ups|3|AMRAP|Full range']},{name:'Thursday',rows:['Deadlift|5|5|Brace hard','Plank|3|30s|']}]);
assert.deepStrictEqual(D['dayslines.pdf'],[{name:'Tuesday',rows:['Squat|4|8|keep chest up','Lunge|3|10|each leg','Calf raise|3|15|']},{name:'Thursday',rows:['Bench|4|6|']}]);
assert.deepStrictEqual(D['daycol.xlsx'],[{name:'Tuesday',rows:['Leg press|4|12|Slow down','Hip thrust|3|10|']},{name:'Thursday',rows:['Overhead press|4|8|Strict','Lat pulldown|3|12|']}]);
assert.deepStrictEqual(D['daysheets.xlsx'],[{name:'Tuesday',rows:['Front squat|4|6|Elbows up']},{name:'Thursday',rows:['Row|4|10|']}]);
assert.deepStrictEqual(D['real_gym.xlsx'],[{name:'Tuesday',rows:['Barbell back squat|3|5|Brace trunk. Controlled depth.','Dumbbell bench press|3|5|Press smoothly. Stable shoulders.','Supported one-arm dumbbell row|3|5|Per side. Keep trunk still. No twisting.']},{name:'Thursday',rows:['Barbell deadlift from floor|3|5|Bar close. Reset each rep.','Dumbbell split squat|3|5|Per leg. Feet planted. Controlled depth.','Standing dumbbell overhead press|3|5|Brace trunk. Avoid leaning back.']}]);
assert.ok(vis.includes('Barbell back squat')&&vis.includes('Brace trunk. Controlled depth.')&&vis.includes('3 x 5'),vis);
assert.ok(!vis.includes('Front squat'),vis);
assert.deepStrictEqual(errs,[]);console.log('import run passed');
})();
