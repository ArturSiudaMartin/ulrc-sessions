const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert');
const html=fs.readFileSync('../ulrc.html','utf8');
const errs=[];
const dom=new JSDOM('<!doctype html><html><body>'+html+'</body></html>',{runScripts:'dangerously',pretendToBeVisual:true,
  beforeParse(w){w.matchMedia=()=>({matches:false});w.addEventListener('error',e=>errs.push(e.message));}});
const d=dom.window.document,$=s=>d.querySelector(s),click=el=>el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
const btn=t=>[...d.querySelectorAll('button')].find(b=>b.textContent.trim()===t);
const txt=()=>$('#list').textContent.replace(/\s+/g,' ');
assert.ok(!errs.length,errs.join());
assert.ok(txt().includes('No sessions yet. Use Admin view to add them.'));
assert.strictEqual($('#admin').hidden,true);
click($('#adminbtn'));assert.strictEqual($('#admin').hidden,false);assert.strictEqual($('#adminbtn').textContent,'Member view');
assert.ok(btn('Remove example sessions').disabled);
click(btn('Load example sessions'));assert.ok(txt().includes('4 of 4, plus 1 of 4 on bike'));assert.ok(!btn('Remove example sessions').disabled);
// add a session through the form
click(btn('Add session'));
$('#f-date').value='2026-11-03';$('#f-time').value='6:45';$('#f-type').value='run';
$('#f-type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.strictEqual($('#f-limit-wrap').hidden,true);
$('#f-type').value='weights';$('#f-type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.strictEqual($('#f-limit-wrap').hidden,false);
$('#f-limit').value='0';$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.strictEqual($('#f-err').hidden,false);assert.ok($('#f-err').textContent.includes('limit'));
$('#f-limit').value='6';$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.ok(!$('form'));assert.ok(txt().includes('06:45'));assert.ok(txt().includes('0 of 6'));
// remove examples leaves the new session
click(btn('Remove example sessions'));assert.ok(!txt().includes('4 of 4'));assert.ok(txt().includes('06:45'));
// admin add a member beyond the limit, then delete with confirmation
assert.ok(!btn('Add member'));assert.ok(!d.querySelector('select[id^="add-"]'));
click(btn('Delete session'));assert.ok(btn('Confirm delete'));click(btn('Cancel'));assert.ok(txt().includes('06:45'));
click(btn('Delete session'));click(btn('Confirm delete'));assert.ok(txt().includes('No sessions yet.'));
// member view hides admin controls
click(btn('Load example sessions'));assert.ok(btn('Remove'));click($('#adminbtn'));
assert.ok(!btn('Edit session'));assert.ok(!btn('Remove'));assert.ok(btn('Leave'));assert.ok(btn('Join on bike'));
assert.ok(txt().includes('You can only be in one morning session at a time.'));
assert.deepStrictEqual(errs,[]);
// pieces on a session
click($('#adminbtn'));
assert.ok(txt().includes('6 x 2k, 5min Rest, Rate 26'));                       // members see the example's pieces
click(btn('Remove example sessions'));click(btn('Add session'));
$('#f-date').value='2026-11-05';$('#f-time').value='06:30';$('#f-type').value='erg';$('#f-limit').value='10';
assert.strictEqual(d.querySelectorAll('.blk').length,0);                       // none until you add them
click(btn('Add pieces'));click(btn('Add pieces'));
const bs=[...d.querySelectorAll('.blk')];assert.strictEqual(bs.length,2);
const fill=(el,o)=>Object.entries(o).forEach(([k,v])=>{el.querySelector('.b-'+k).value=v;});
fill(bs[0],{n:'8',piece:'500m',rest:'2 mins',rate:'30',notes:'<b>hard</b>\nfinish strong'});fill(bs[1],{n:'4',piece:'1k',rate:'RP'});
$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.deepStrictEqual([...d.querySelectorAll('#list .bl b')].map(e=>e.textContent),['8 x 500m, 2 mins Rest, Rate 30','4 x 1k, Rate RP']);
assert.ok(!d.querySelector('#list .bl span b'));assert.ok(d.querySelector('#list .bl span').textContent.includes('finish strong'));   // markup shown as text
click(btn('Edit session'));assert.strictEqual(d.querySelectorAll('.blk').length,2);
$('#f-time').value='07:00';click(btn('Remove'));assert.strictEqual($('#f-time').value,'07:00');   // removing a block keeps typed values
assert.strictEqual(d.querySelectorAll('.blk').length,1);
$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.deepStrictEqual([...d.querySelectorAll('#list .bl b')].map(e=>e.textContent),['4 x 1k, Rate RP']);
click(btn('Edit session'));click(btn('Remove'));$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.ok(!d.querySelector('#list .blocks'));assert.ok(txt().includes('07:00'));           // a session with just a type and a time
// pieces are for erg only, and the home screen shows today's erg pieces
const p2=n=>String(n).padStart(2,'0'),T=new Date(),today=`${T.getFullYear()}-${p2(T.getMonth()+1)}-${p2(T.getDate())}`;
const iso=x=>`${x.getFullYear()}-${p2(x.getMonth()+1)}-${p2(x.getDate())}`,dm=x=>`${p2(x.getDate())}/${p2(x.getMonth()+1)}/${x.getFullYear()}`;
const chg=()=>$('#f-type').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
const submit=()=>$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.ok(today!=='2026-11-02'||$('#wod').textContent.includes('Ergo, from the timetable'));
assert.ok(!btn('Add workout'));assert.ok(!d.querySelector('#f-warm'));assert.ok(!d.querySelector('#f-wdate'));   // the separate workout form is gone
click(btn('Add session'));assert.strictEqual($('#f-pieces').hidden,false);        // erg is the default
['run','weights'].forEach(t=>{$('#f-type').value=t;chg();assert.strictEqual($('#f-pieces').hidden,true);});
$('#f-type').value='erg';chg();assert.strictEqual($('#f-pieces').hidden,false);click(btn('Cancel'));
const addErg=(time,n)=>{click(btn('Add session'));$('#f-date').value=iso(T);$('#f-time').value=time;$('#f-type').value='erg';chg();
  click(btn('Add pieces'));fill(d.querySelector('.blk'),{n,piece:'2k',rest:'5 mins',rate:'26',notes:'hold the rate'});submit();};
addErg('18:00','4');addErg('06:30','6');
const wt=$('#wod').textContent;
assert.ok(wt.includes('6 x 2k, 5 mins Rest, Rate 26')&&wt.includes('4 x 2k')&&wt.includes('hold the rate'));
assert.ok(wt.indexOf('06:30')<wt.indexOf('18:00'));                              // start-time order
// pieces typed on an erg form are dropped if the type is changed to run before saving
click(btn('Add session'));$('#f-date').value=iso(T);$('#f-time').value='17:00';click(btn('Add pieces'));fill(d.querySelector('.blk'),{n:'9',piece:'9k'});
$('#f-type').value='run';chg();submit();
assert.ok(!txt().includes('9 x 9k'));assert.ok(!$('#wod').textContent.includes('9 x 9k'));
// editing an erg session with pieces to weights removes them from the home screen
click([...d.querySelectorAll('button')].filter(b=>b.textContent==='Edit session')[0]);   // first card is today's 06:30 erg
assert.strictEqual(d.querySelectorAll('.blk').length,1);
$('#f-type').value='weights';chg();submit();assert.ok(!$('#wod').textContent.includes('6 x 2k'));assert.ok($('#wod').textContent.includes('4 x 2k'));
// member view shows the workout but no admin controls
click($('#adminbtn'));assert.ok($('#wod').textContent.includes('4 x 2k'));assert.ok(!btn('Add session'));assert.ok(!btn('Edit session'));click($('#adminbtn'));
// weights plans
const xfill=(el,o)=>Object.entries(o).forEach(([k,v])=>{el.querySelector('.x-'+k).value=v;});
click(btn('Add plan'));assert.strictEqual(d.querySelectorAll('.blk').length,1);              // starts with one blank exercise row
submit();assert.ok($('#f-err').textContent.includes('name'));
$('#f-pname').value='Pull day';submit();assert.ok($('#f-err').textContent.includes('at least one exercise'));
click(btn('Add exercise'));const xr=[...d.querySelectorAll('.blk')];assert.strictEqual(xr.length,2);
xfill(xr[0],{name:'Deadlift',sets:'3',reps:'5'});xfill(xr[1],{name:'Pull-up',sets:'4'});
submit();assert.ok($('#admin').textContent.includes('Pull day'));
// the plan can be picked on a weights session only
click(btn('Add session'));assert.strictEqual($('#f-plan-wrap').hidden,true);                 // erg by default
$('#f-type').value='weights';chg();assert.strictEqual($('#f-plan-wrap').hidden,false);
$('#f-type').value='run';chg();assert.strictEqual($('#f-plan-wrap').hidden,true);click(btn('Cancel'));
click([...d.querySelectorAll('button')].filter(b=>b.textContent==='Edit session')[0]);       // first card is today's 06:30, now a weights session
assert.strictEqual($('#f-plan-wrap').hidden,false);
const pick=name=>{const o=[...$('#f-plan').options].find(x=>x.textContent===name);$('#f-plan').value=o.value;};
pick('Pull day');submit();
assert.ok(txt().includes('Pull day')&&txt().includes('Deadlift')&&txt().includes('3 x 5')&&txt().includes('Pull-up')&&txt().includes('4 sets'));
click($('#adminbtn'));assert.ok(txt().includes('Deadlift'));assert.ok(!btn('Add plan'));click($('#adminbtn'));   // members see the plan, not the controls
// editing a plan updates the sessions that use it
click(btn('Edit'));d.querySelector('.x-name').value='Trap bar deadlift';submit();
assert.ok(txt().includes('Trap bar deadlift'));assert.ok(!txt().includes('Deadlift 3'));
// deleting a plan: kept on the session, not offered again
const del=()=>[...d.querySelectorAll('#admin button')].filter(b=>b.textContent==='Delete');
click(del()[0]);assert.ok(btn('Confirm delete'));click(btn('Cancel'));assert.ok($('#admin').textContent.includes('Pull day'));
click(del()[0]);click(btn('Confirm delete'));
assert.ok(!$('#admin').textContent.includes('Pull day'));assert.ok(txt().includes('Trap bar deadlift'));
click(btn('Add session'));$('#f-type').value='weights';chg();assert.deepStrictEqual([...$('#f-plan').options].map(o=>o.textContent),['No plan']);click(btn('Cancel'));
click([...d.querySelectorAll('button')].filter(b=>b.textContent==='Edit session')[0]);
assert.ok([...$('#f-plan').options].some(o=>o.textContent==='Pull day (deleted)'));            // still selected on the session that has it
assert.strictEqual($('#f-plan').selectedOptions[0].textContent,'Pull day (deleted)');
submit();assert.ok(txt().includes('Trap bar deadlift'));                                       // saving without changing keeps it
// example sessions bring an example plan, and removing them takes it away
click(btn('Load example sessions'));assert.ok($('#admin').textContent.includes('Example plan'));assert.ok(txt().includes('Bent-over row'));
click(btn('Remove example sessions'));assert.ok(!$('#admin').textContent.includes('Example plan'));assert.ok(!txt().includes('Bent-over row'));
// optional note on every type
click(btn('Add session'));assert.ok($('#f-note'));
$('#f-date').value='2026-12-20';$('#f-time').value='07:00';$('#f-type').value='run';chg();$('#f-note').value='Meet at the boathouse <b>x</b>';submit();
assert.ok(txt().includes('Meet at the boathouse <b>x</b>'));                       // shown as plain text
// timetable in the add form (today is in the timetable when this runs on 02/11/2026)
const on=v=>{$('#f-date').value=v;$('#f-date').dispatchEvent(new dom.window.Event('input',{bubbles:true}));};
click(btn('Add session'));
on('');assert.ok($('#f-tt').textContent.includes('Enter a date'));
on('2026-12-01');assert.ok($('#f-tt').textContent.includes('nothing for 01/12/2026'));
on('2026-11-08');assert.ok($('#f-tt').textContent.includes('Off in the timetable'));
on('2026-11-04');assert.ok($('#f-tt').textContent.includes('Wednesday 04/11/2026'));
const use=()=>[...$('#f-tt').querySelectorAll('button')];assert.strictEqual(use().length,2);
assert.ok($('#f-tt').textContent.includes('3 x 18min, 5min Rest, Rate 22/24/26')&&$('#f-tt').textContent.includes('10k Club Run'));
click(use()[1]);assert.strictEqual($('#f-type').value,'run');assert.strictEqual($('#f-note').value,'10k Club Run');assert.strictEqual($('#f-pieces').hidden,true);
assert.ok($('#f-tt').textContent.includes('Run (picked)'));
click(use()[0]);assert.strictEqual($('#f-type').value,'erg');assert.strictEqual($('#f-pieces').hidden,false);   // picking another swaps it
assert.ok(!$('#f-tt').textContent.includes('Run (picked)'));assert.ok($('#f-tt').textContent.includes('Ergo (picked)'));
assert.strictEqual(d.querySelectorAll('.blk').length,1);assert.strictEqual(d.querySelector('.b-rate').value,'22/24/26');
assert.strictEqual($('#f-note').value,'');
submit();assert.ok($('#f-err').textContent.includes('start time'));                 // the admin adds the time
d.querySelector('.b-notes').value='Edited before saving';$('#f-time').value='6:15';submit();
assert.ok(txt().includes('3 x 18min, 5min Rest, Rate 22/24/26'));assert.ok(txt().includes('Edited before saving'));
click(btn('Add session'));on('2026-11-04');
assert.ok($('#f-tt').textContent.includes('Already added'));assert.strictEqual(use().length,1);   // the erg is taken, the run is still offered
click(use()[0]);on('2026-11-05');assert.strictEqual($('#f-ttkey').value,'');        // changing the date forgets the pick
click(btn('Cancel'));
// GYM picks a plan with the same name
click(btn('Add plan'));$('#f-pname').value='GYM 1';xfill(d.querySelector('.blk'),{name:'Squat',sets:'4',reps:'6'});submit();
click(btn('Add session'));on('2026-11-03');click(use()[1]);
assert.strictEqual($('#f-type').value,'weights');assert.strictEqual($('#f-plan').selectedOptions[0].textContent,'GYM 1');assert.strictEqual($('#f-note').value,'');
$('#f-time').value='18:00';submit();assert.ok(txt().includes('Squat'));
click(btn('Add session'));on('2026-11-05');click(use()[1]);assert.strictEqual($('#f-plan').value,'');assert.strictEqual($('#f-note').value,'GYM 2');click(btn('Cancel'));
// the edit form has no timetable box
click([...d.querySelectorAll('button')].filter(b=>b.textContent==='Edit session')[0]);assert.ok(!d.querySelector('#f-tt'));click(btn('Cancel'));
// deleting a timetable session offers it again
const card=t=>[...d.querySelectorAll('.sess')].find(li=>li.textContent.includes(t));
click([...card('Edited before saving').querySelectorAll('button')].find(b=>b.textContent==='Delete session'));click(btn('Confirm delete'));
click(btn('Add session'));on('2026-11-04');assert.strictEqual(use().length,2);click(btn('Cancel'));
// limit: shown with a Change button, no default limit setting; timetable box comes after the note
assert.ok(!d.querySelector('#deflimit'));assert.ok(!$('#admin').textContent.includes('Default limit'));
click(btn('Add session'));
assert.strictEqual($('#f-limit').hidden,true);assert.strictEqual($('#f-limit-text').textContent,'20');
const order=[...d.querySelector('form').querySelectorAll('#f-type,#f-note,#f-tt,#f-limit-wrap')].map(e=>e.id);
assert.deepStrictEqual(order,['f-type','f-limit-wrap','f-note','f-tt']);
click(btn('Change'));assert.strictEqual($('#f-limit').hidden,false);assert.strictEqual($('#f-limit-show').hidden,true);
$('#f-date').value='2026-12-21';$('#f-time').value='07:00';$('#f-limit').value='12';submit();
assert.ok(txt().includes('0 of 12'));
click(btn('Add session'));$('#f-date').value='2026-12-22';$('#f-time').value='07:00';submit();assert.ok(txt().includes('0 of 20'));   // not changed: 20
const ec=[...d.querySelectorAll('.sess')].find(li=>li.textContent.includes('0 of 12'));
click([...ec.querySelectorAll('button')].find(b=>b.textContent==='Edit session'));assert.strictEqual($('#f-limit-text').textContent,'12');assert.ok(!d.querySelector('#f-tt'));
click(btn('Change'));$('#f-limit').value='0';submit();assert.ok($('#f-err').textContent.includes('limit'));click(btn('Cancel'));
// the form has no morning/evening choice; the time decides
click(btn('Add session'));assert.ok(!$('#f-period'));
const addAt=(time)=>{click(btn('Add session'));$('#f-date').value='2026-11-20';$('#f-time').value=time;$('#f-type').value='run';
  $('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));};
const per=time=>[...d.querySelectorAll('.sess')].find(li=>li.querySelector('.time').textContent===time).querySelector('.per').textContent;
addAt('12:00');addAt('12:01');addAt('07:00');
assert.deepStrictEqual([per('12:00'),per('12:01'),per('07:00')],['Morning','Evening','Morning']);
click([...d.querySelectorAll('button')].filter(b=>b.textContent==='Edit session')[0]);
assert.strictEqual($('#f-date').type,'date');assert.ok(/^\d{4}-\d\d-\d\d$/.test($('#f-date').value));const t=$('#f-time').value;$('#f-time').value='19:00';$('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
assert.ok(per('19:00')==='Evening',t);
// the day's plan is recommended on a weights session
click(btn('Add plan'));$('#f-pname').value='Tuesday';xfill(d.querySelector('.blk'),{name:'Back squat',sets:'3',reps:'5'});submit();
click(btn('Add plan'));$('#f-pname').value='Thursday';xfill(d.querySelector('.blk'),{name:'Deadlift',sets:'3',reps:'5'});submit();
const selTxt=()=>$('#f-plan').selectedOptions[0].textContent;
click(btn('Add session'));on('2026-11-03');$('#f-type').value='weights';chg();
assert.strictEqual(selTxt(),'Tuesday (recommended)');
on('2026-11-05');assert.strictEqual(selTxt(),'Thursday (recommended)');assert.ok(![...$('#f-plan').options].some(o=>o.textContent==='Tuesday (recommended)'));
on('2026-11-04');assert.strictEqual(selTxt(),'No plan');                                          // Wednesday has no plan
on('2026-11-03');$('#f-plan').value=[...$('#f-plan').options].find(o=>o.textContent==='GYM 1').value;
$('#f-plan').dispatchEvent(new dom.window.Event('change',{bubbles:true}));on('2026-11-10');
assert.strictEqual(selTxt(),'GYM 1');assert.ok([...$('#f-plan').options].some(o=>o.textContent==='Tuesday (recommended)'));   // the admin's pick stays
$('#f-time').value='18:00';submit();assert.ok(txt().includes('Squat'));
// timetable: GYM 1 on a Tuesday uses the plan called GYM 1; GYM 2 on Thursday has no GYM 2 plan, so the Thursday plan
click(btn('Add session'));on('2026-11-05');click(use()[1]);assert.strictEqual(selTxt(),'Thursday (recommended)');assert.strictEqual($('#f-note').value,'');
$('#f-time').value='18:00';submit();assert.ok(txt().includes('Deadlift'));
// editing keeps the saved plan and only marks the recommended one
const ce=[...d.querySelectorAll('.sess')].find(li=>li.textContent.includes('Deadlift')&&li.textContent.includes('Thursday'));
click([...ce.querySelectorAll('button')].find(b=>b.textContent==='Edit session'));on('2026-11-10');
assert.strictEqual(selTxt(),'Thursday');assert.ok([...$('#f-plan').options].some(o=>o.textContent==='Tuesday (recommended)'));click(btn('Cancel'));
click(btn('Add session'));on('2026-12-23');$('#f-time').value='17.15';$('#f-type').value='run';chg();submit();
assert.ok(!d.querySelector('#f-err:not([hidden])'));assert.ok([...d.querySelectorAll('.time')].some(e=>e.textContent==='17:15'));
// bike places: the button turns into a disabled "Bikes full" at 4
click(btn('Add session'));on('2026-12-24');$('#f-time').value='06:00';submit();
const card24=()=>[...d.querySelectorAll('section')].find(s=>s.querySelector('h3').textContent.includes('24/12/2026')).querySelector('.sess');
const SESS=()=>dom.window.eval('SESSIONS');['sean','liam','luke','glen'].forEach(m=>{const s=SESS().find(x=>x.date==='2026-12-24');s.signups.push({member:m,bike:true});});
click($('#adminbtn'));click($('#adminbtn'));                                     // re-render
const jb=[...card24().querySelectorAll('button')].find(b=>b.textContent==='Bikes full');assert.ok(jb&&jb.disabled);
assert.ok(card24().textContent.includes('0 of 20, plus 4 of 4 on bike'));assert.ok(card24().querySelector('.full').textContent==='Bikes full');
assert.deepStrictEqual(errs,[]);
console.log('page run passed');
