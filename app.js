(() => {
  "use strict";
  const STORAGE_KEY = "personal-calendar-tracker-v1";
  const MONTHS = ["январь","февраль","март","апрель","май","июнь","июль","август","сентябрь","октябрь","ноябрь","декабрь"];
  const MONTHS_GEN = ["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
  const WEEKDAYS = ["воскресенье","понедельник","вторник","среда","четверг","пятница","суббота"];
  const STATE_NAMES = {1:"Лёгкое",2:"Среднее",3:"Мясо",4:"2007в"};
  const $ = id => document.getElementById(id);
  const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const parseDate = key => { const [y,m,d] = key.split("-").map(Number); return new Date(y,m-1,d,12,0,0,0); };
  const todayKey = localDate();
  const dateLabel = key => { const d = parseDate(key); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}, ${WEEKDAYS[d.getDay()]}`; };
  const pluralDays = n => `${n} ${n%10===1 && n%100!==11 ? "день" : (n%10>=2 && n%10<=4 && !(n%100>=12 && n%100<=14) ? "дня" : "дней")}`;
  const dayDiff = (a,b) => Math.round((parseDate(b)-parseDate(a))/86400000);
  const emptyRecord = () => ({beer:false, hash:false, state:0, note:""});
  let data = loadData();
  let view = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12);
  let selectedDate = null;
  let toastTimer = null;
  let touchStartX = null;
  let longPressTimer = null;
  let longPressTriggered = false;

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {version:1, days:{}};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.days || typeof parsed.days !== "object") return {version:1,days:{}};
      return {version:1,days:parsed.days};
    } catch { return {version:1,days:{}}; }
  }
  function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
  function getRecord(key) { return {...emptyRecord(), ...(data.days[key] || {})}; }
  function setRecord(key, record) {
    const clean = {beer:!!record.beer, hash:!!record.hash, state:(record.beer||record.hash) ? Number(record.state)||0 : 0, note:String(record.note||"")};
    if (!clean.beer && !clean.hash && !clean.state && !clean.note) delete data.days[key];
    else data.days[key] = clean;
    save(); render();
  }
  function isClean(key) {
    if (key > todayKey) return false;
    const r = getRecord(key);
    return !r.beer && !r.hash;
  }
  function allKeys() { return Object.keys(data.days).filter(k => k <= todayKey).sort(); }
  function firstMark() { return allKeys().find(k => { const r=getRecord(k); return r.beer || r.hash; }) || null; }
  function streaks() {
    const first = firstMark();
    if (!first) return {current:0,best:0};
    let current=0, best=0, run=0;
    const start = parseDate(first), end = parseDate(todayKey);
    for (let d=new Date(start); d<=end; d.setDate(d.getDate()+1)) {
      const key=localDate(d);
      if (isClean(key)) { run++; best=Math.max(best,run); }
      else run=0;
    }
    for (let d=new Date(end); d>=start; d.setDate(d.getDate()-1)) {
      const key=localDate(d);
      if (!isClean(key)) break;
      current++;
    }
    return {current,best};
  }
  function renderHeader() {
    const d = new Date();
    $("todayDate").textContent = `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}, ${WEEKDAYS[d.getDay()]}`;
    const marks = [];
    for (const [field,label] of [["beer","Пиво"],["hash","Гашиш"]]) {
      const found = allKeys().filter(k => getRecord(k)[field]).at(-1);
      if (found) {
        const ago=dayDiff(found,todayKey);
        marks.push(ago===0 ? `${label}: сегодня` : `Без ${label.toLowerCase()}: ${pluralDays(ago)}`);
      }
    }
    $("lastMarks").textContent = marks.join(" · ");
    $("lastMarks").hidden = marks.length===0;
  }
  function renderCalendar() {
    const year=view.getFullYear(), month=view.getMonth();
    $("monthTitle").textContent = `${MONTHS[month]} ${year}`;
    const isCurrent = year===new Date().getFullYear() && month===new Date().getMonth();
    $("todayButton").hidden = isCurrent;
    const firstDow=(new Date(year,month,1).getDay()+6)%7;
    const count=new Date(year,month+1,0).getDate();
    const grid=$("calendarGrid"); grid.innerHTML="";
    for (let day=1;day<=count;day++) {
      const d=new Date(year,month,day,12), key=localDate(d), r=getRecord(key);
      const future=key>todayKey;
      const btn=document.createElement("button");
      btn.type="button"; btn.className="day";
      if (key===todayKey) btn.classList.add("today");
      if (future) { btn.classList.add("future"); btn.disabled=true; }
      else if (r.beer && r.hash) btn.classList.add("both");
      else if (r.beer) btn.classList.add("beer-only");
      else if (r.hash) btn.classList.add("hash-only");
      btn.setAttribute("aria-label", `${day} ${MONTHS_GEN[month]}${r.beer||r.hash ? ", "+[r.beer?"пиво":"",r.hash?"гашиш":""].filter(Boolean).join(" и ") : ""}`);
      const number=document.createElement("span"); number.className="day-number"; number.textContent=day; btn.append(number);
      const dots=document.createElement("span"); dots.className="dots";
      for(let i=0;i<(r.state||0);i++){const dot=document.createElement("i");dot.className="dot";dots.append(dot);}
      btn.append(dots);
      if (!future) btn.addEventListener("click",()=>openDay(key));
      grid.append(btn);
    }
    renderStats(year,month);
  }
  function renderStats(year,month) {
    let beer=0,hash=0,both=0,clean=0;
    const count=new Date(year,month+1,0).getDate();
    for(let day=1;day<=count;day++){
      const key=localDate(new Date(year,month,day,12));
      if(key>todayKey) continue;
      const r=getRecord(key);
      if(r.beer) beer++;
      if(r.hash) hash++;
      if(r.beer&&r.hash) both++;
      if(!r.beer&&!r.hash) clean++;
    }
    $("beerCount").textContent=beer; $("hashCount").textContent=hash;
    $("bothCount").textContent=both; $("cleanCount").textContent=clean;
  }
  function renderStreaks() {
    const s=streaks();
    $("currentStreak").textContent=pluralDays(s.current);
    $("bestStreak").textContent=pluralDays(s.best);
  }
  function render() { renderHeader(); renderCalendar(); renderStreaks(); }
  function openDay(key) {
    selectedDate=key;
    $("sheetDate").textContent=dateLabel(key);
    const r=getRecord(key);
    $("beerToggle").setAttribute("aria-pressed",String(r.beer));
    $("hashToggle").setAttribute("aria-pressed",String(r.hash));
    $("stateSection").hidden=!(r.beer||r.hash);
    $("noteInput").value=r.note;
    updateStateButtons(r.state);
    $("scrim").classList.add("open"); $("daySheet").classList.add("open");
  }
  function closeDay() {
    $("scrim").classList.remove("open"); $("daySheet").classList.remove("open");
    if (document.activeElement===$("noteInput")) $("noteInput").blur();
  }
  function updateStateButtons(state) {
    document.querySelectorAll("#stateOptions button").forEach(b=>b.classList.toggle("selected",Number(b.dataset.state)===state));
  }
  function updateSelected(patch) {
    if(!selectedDate) return;
    const r=getRecord(selectedDate);
    const next={...r,...patch};
    if(!next.beer&&!next.hash) next.state=0;
    setRecord(selectedDate,next);
    $("beerToggle").setAttribute("aria-pressed",String(next.beer));
    $("hashToggle").setAttribute("aria-pressed",String(next.hash));
    $("stateSection").hidden=!(next.beer||next.hash);
    updateStateButtons(next.state);
    $("noteInput").value=next.note;
  }
  function moveMonth(delta) {
    view=new Date(view.getFullYear(),view.getMonth()+delta,1,12);
    renderCalendar();
  }
  function showToast(message) {
    const t=$("toast"); t.textContent=message; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove("show"),2200);
  }
  function openBackup() { $("backupMenu").classList.add("open"); }
  function closeBackup() { $("backupMenu").classList.remove("open"); }
  function exportJSON() {
    const blob=new Blob([JSON.stringify({app:"personal-calendar-tracker",version:1,exportedAt:new Date().toISOString(),days:data.days},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url; a.download=`tracker-backup-${todayKey}.json`; document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    closeBackup(); showToast("Резервная копия подготовлена");
  }
  function importJSON(file) {
    if(!file) return;
    const reader=new FileReader();
    reader.onload=()=>{
      try {
        const parsed=JSON.parse(String(reader.result));
        const source=parsed && parsed.days;
        if(!source || typeof source!=="object" || Array.isArray(source)) throw new Error("format");
        const clean={};
        for(const [key,value] of Object.entries(source)) {
          if(!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value!=="object") continue;
          const d=parseDate(key);
          if(localDate(d)!==key) continue;
          clean[key]={beer:!!value.beer,hash:!!value.hash,state:Number(value.state)>=1&&Number(value.state)<=4?Number(value.state):0,note:typeof value.note==="string"?value.note:""};
          if(!clean[key].beer&&!clean[key].hash) clean[key].state=0;
        }
        if(!confirm("Импорт заменит все текущие записи. Продолжить?")) return;
        data={version:1,days:clean}; save(); render(); closeBackup(); showToast("Импорт завершён");
      } catch { showToast("Не удалось прочитать этот JSON"); }
      $("importFile").value="";
    };
    reader.readAsText(file);
  }

  $("prevMonth").addEventListener("click",()=>moveMonth(-1));
  $("nextMonth").addEventListener("click",()=>moveMonth(1));
  $("todayButton").addEventListener("click",()=>{view=new Date(new Date().getFullYear(),new Date().getMonth(),1,12);renderCalendar();});
  $("closeSheet").addEventListener("click",closeDay);
  $("scrim").addEventListener("click",closeDay);
  $("beerToggle").addEventListener("click",()=>{const r=getRecord(selectedDate);updateSelected({beer:!r.beer});});
  $("hashToggle").addEventListener("click",()=>{const r=getRecord(selectedDate);updateSelected({hash:!r.hash});});
  $("stateOptions").addEventListener("click",e=>{
    const b=e.target.closest("button[data-state]"); if(!b||!selectedDate)return;
    const r=getRecord(selectedDate); if(!r.beer&&!r.hash)return;
    const state=Number(b.dataset.state); updateSelected({state:r.state===state?0:state});
  });
  $("noteInput").addEventListener("input",()=>{if(selectedDate){const r=getRecord(selectedDate);setRecord(selectedDate,{...r,note:$("noteInput").value});}});
  $("dateHeading").addEventListener("contextmenu",e=>{e.preventDefault();openBackup();});
  $("dateHeading").addEventListener("touchstart",()=>{longPressTriggered=false;longPressTimer=setTimeout(()=>{longPressTriggered=true;openBackup();},600);},{passive:true});
  ["touchend","touchcancel","touchmove"].forEach(name=>$("dateHeading").addEventListener(name,()=>clearTimeout(longPressTimer),{passive:true}));
  $("dateHeading").addEventListener("click",()=>{if(longPressTriggered){longPressTriggered=false;return;}});
  $("exportButton").addEventListener("click",exportJSON);
  $("importButton").addEventListener("click",()=>$("importFile").click());
  $("importFile").addEventListener("change",e=>importJSON(e.target.files[0]));
  $("cancelBackup").addEventListener("click",closeBackup);
  document.addEventListener("click",e=>{if(!$("backupMenu").contains(e.target)&&e.target!==$("dateHeading"))closeBackup();});
  $("calendarGrid").addEventListener("touchstart",e=>{touchStartX=e.changedTouches[0].clientX;},{passive:true});
  $("calendarGrid").addEventListener("touchend",e=>{
    if(touchStartX===null)return; const dx=e.changedTouches[0].clientX-touchStartX; touchStartX=null;
    if(Math.abs(dx)>55)moveMonth(dx<0?1:-1);
  },{passive:true});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeDay();closeBackup();}});
  if("serviceWorker" in navigator && location.protocol!=="file:") {
    window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
  }
  render();
})();