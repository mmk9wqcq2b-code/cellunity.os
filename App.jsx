import { useState, useCallback } from "react";

// ─── API ──────────────────────────────────────────────────────────────────────
const BASE_SYS = () => `Du bist ein Elite-Coach für Zinzino Network Marketing (Cellunity Brand, Standort Bern, Schweiz/DACH).
Produkte: BalanceOil+ (Omega-3/Polyphenole), Zinobiotic+ (Darmgesundheit), Balance Test (Omega-6:3-Bluttest), LeanShake, ZinoBiotic.
Dual-Funnel: Kunden (Gesundheit) + Partner (Einkommen/Business). GoHighLevel als CRM. Faceless Content System.
Ton: ruhig, sachlich, ehrlich — KEIN Hype, keine übertriebenen Versprechen. Keine Heilsversprechen.
Zielgruppe: 25-55 Jahre, gesundheitsbewusst, DACH. Heute: ${new Date().toLocaleDateString('de-CH',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})}.
Antworte IMMER auf Deutsch. Sei konkret, direkt und actionable.`;

async function ai(prompt, sys = BASE_SYS) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: typeof sys==='function'?sys():sys,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error.message);
  return d.content[0].text;
}

// ─── GLOBAL SHARED STATE — alle Agenten lesen/schreiben hier ─────────────────
const LIVE = {
  events:    [],   // EventAgent → sync on every change
  pipeline:  [],   // PipelineAgent → sync on every change
  kpis:      {},   // KpiAgent → sync on save
  firmen:    [],   // FirmenkundenAgent → sync
  phase:     "1",  // Current phase — user sets in ToDo
  get eventSummary() {
    if(!this.events.length) return "Kein Event erfasst";
    return this.events.map(e=>{
      const t=e.teilnehmer||[];
      const came=t.filter(x=>x.status==="gekommen").length;
      const nein=t.filter(x=>x.status==="nein").length;
      const fu=t.filter(x=>x.status==="followup").length;
      const int=t.filter(x=>x.status==="interessiert").length;
      const partner=t.filter(x=>x.status==="partner").length;
      return `"${e.name}" (${e.datum}): ${t.length} eingeladen, ${came} gekommen, ${nein} nicht da, ${fu} follow-up, ${int} interessiert, ${partner} Partner`;
    }).join(" | ");
  },
  get pipelineSummary() {
    if(!this.pipeline.length) return "Pipeline leer — 0 Leads";
    const stages=["lead","kontakt","interesse","call","partner","kunde"];
    return stages.map(s=>{
      const n=this.pipeline.filter(l=>l.stage===s).length;
      return n>0?`${s}:${n}`:"";
    }).filter(Boolean).join(", ") || "Pipeline leer";
  },
  get kpiSummary() {
    const k=this.kpis;
    if(!Object.keys(k).length) return "Keine KPIs erfasst";
    return `Kunden:${k.kunden||0} Partner:${k.partner||0} Follower:${k.follower||0} Posts/Wo:${k.posts||0} Umsatz:CHF${k.umsatz||0}`;
  },
  get topContacts() {
    // Firmenkunden with status kontakt/termin that need follow-up
    const open = this.firmen.filter(f=>["kontakt","termin","recherche"].includes(f.status));
    if(!open.length) return "Keine offenen Firmenkontakte";
    return open.slice(0,5).map(f=>`${f.name}${f.kontakt?" ("+f.kontakt+")":""} [${f.status}]`).join(", ");
  }
};

// ─── SHARED UI ────────────────────────────────────────────────────────────────
const G = "#1D9E75";
const G2 = "#0F6E56";

function Spin() {
  return <span style={{ display:"inline-block",width:13,height:13,border:"2px solid #e5e7eb",borderTopColor:G,borderRadius:"50%",animation:"spin .6s linear infinite",verticalAlign:"middle",marginRight:7 }} />;
}
function CopyBtn({ text }) {
  const [ok,setOk] = useState(false);
  return <button onClick={()=>{navigator.clipboard.writeText(text);setOk(true);setTimeout(()=>setOk(false),2000);}} style={s.copy}>{ok?"✓":"Kopieren"}</button>;
}
function CopyBtnLabel({ label, text }) {
  const [ok,setOk]=useState(false);
  return <button onClick={()=>{navigator.clipboard.writeText(text);setOk(true);setTimeout(()=>setOk(false),1500);}}
    style={{fontSize:10,padding:"3px 8px",border:"1px solid #e5e7eb",borderRadius:6,background:ok?"#f0fdf8":"#f9fafb",color:ok?G:"#6b7280",cursor:"pointer",fontWeight:ok?700:400}}>
    {ok?"✓":label}
  </button>;
}
function Btn({ onClick, loading, label, icon, disabled }) {
  return <button onClick={onClick} disabled={loading||disabled} style={{...s.primaryBtn, opacity:(loading||disabled)?0.6:1}}>
    {loading ? <><Spin/>{label}...</> : <>{icon} {label}</>}
  </button>;
}
function Output({ text, loading }) {
  if (loading) return <div style={s.outputBox}><Spin/>Arbeite...</div>;
  if (!text) return <div style={{...s.outputBox,color:"#9ca3af",fontStyle:"italic"}}>Klicke auf Generieren um zu starten →</div>;
  const html = text
    .replace(/\*\*(.*?)\*\*/g,"<strong>$1</strong>")
    .replace(/\n---\n/g,"<hr style='border:none;border-top:1px solid #f3f4f6;margin:12px 0'/>")
    .replace(/\n/g,"<br/>");
  return <div style={s.outputBox} dangerouslySetInnerHTML={{__html:html}}/>;
}
function Card({ children, extra }) {
  return <div style={{...s.card,...extra}}>{children}</div>;
}
function Label({ children }) {
  return <div style={s.label}>{children}</div>;
}
function Select({ value, onChange, children }) {
  return <select value={value} onChange={e=>onChange(e.target.value)} style={s.select}>{children}</select>;
}
function TA({ value, onChange, placeholder, rows=4 }) {
  return <textarea value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} rows={rows}
    style={{width:"100%",border:"1px solid #e5e7eb",borderRadius:10,padding:"10px 12px",fontSize:13,fontFamily:"inherit",resize:"vertical",lineHeight:1.7,color:"#111",background:"#fff",marginBottom:12}} />;
}
function Chips({ options, value, onChange }) {
  return <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:14}}>
    {options.map(o=><button key={o} onClick={()=>onChange(o)} style={{
      padding:"5px 13px",borderRadius:20,fontSize:12,cursor:"pointer",border:"1px solid",
      borderColor:value===o?G:"#e5e7eb",background:value===o?G:"#fff",color:value===o?"#fff":"#6b7280"
    }}>{o}</button>)}
  </div>;
}

// ─── STYLES ───────────────────────────────────────────────────────────────────
const s = {
  primaryBtn:{ display:"inline-flex",alignItems:"center",gap:6,padding:"9px 18px",borderRadius:10,fontSize:13,fontWeight:600,background:G,color:"#fff",border:"none",cursor:"pointer",marginBottom:14 },
  ghostBtn:{ padding:"5px 11px",borderRadius:8,fontSize:12,cursor:"pointer",border:"1px solid #e5e7eb",background:"#fff",color:"#6b7280" },
  outputBox:{ background:"#f9fafb",border:"1px solid #f3f4f6",borderRadius:12,padding:"14px 16px",fontSize:13,lineHeight:1.8,color:"#111",minHeight:60 },
  card:{ background:"#fff",border:"1px solid #f3f4f6",borderRadius:12,padding:"14px 16px",marginTop:12 },
  label:{ fontSize:11,fontWeight:600,color:"#6b7280",textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:7 },
  select:{ padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:8,fontSize:13,background:"#fff",color:"#111" },
  copy:{ fontSize:11,padding:"3px 8px",border:"1px solid #e5e7eb",borderRadius:6,background:"#f9fafb",color:"#6b7280",cursor:"pointer" },
  kpiCell:{ background:"#f9fafb",borderRadius:10,padding:"10px 12px" },
  kpiLbl:{ fontSize:11,color:"#6b7280",marginBottom:4 },
  kpiInp:{ width:"100%",border:"1px solid #e5e7eb",borderRadius:6,padding:"6px 8px",fontSize:15,fontWeight:600,background:"#fff",color:"#111" },
};

// ══════════════════════════════════════════════════════════════════════════════
// 2. TAGES-TODO AGENT — Vollautomatisch, hyper-spezifisch, Council-kalibriert
// ══════════════════════════════════════════════════════════════════════════════
function TodoAgent() {
  const [loading, setLoading] = useState(false);
  const [todos,   setTodos]   = useState([]);
  const [done,    setDone]    = useState({});
  const [dateStr, setDateStr] = useState("");

  // ── Full situation context baked in ──────────────────────────────────────
  const SITUATION = `YANNICK'S EXAKTE SITUATION (heute: ${new Date().toLocaleDateString("de-CH",{weekday:"long",day:"2-digit",month:"long",year:"numeric"})}):

PHASE: Woche 1-2 nach dem Business Beauty Balance Event vom 12. Mai 2026.
Nullstart: 0 Partner, 0 Kunden. System steht, GHL läuft, 18 Agenten vorhanden.

COUNCIL-VERDICT (14. Mai): Zu viel System gebaut, zu wenig echte Gespräche. 
Network Marketing = menschliche Konversation zuerst, System zweite Priorität.

DIE 3 NICHT-VERHANDELBAREN PRO TAG:
1. 1 echtes Gespräch (Telefon/DM/persönlich)
2. 1 Faceless Content publizieren (TikTok oder Instagram, Production Mode)
3. 1 GHL-Lead oder Follow-Up nachfassen

AKTUELLE KONTAKTE FÜR HEUTE (live, dynamisch):
Events: ${LIVE.eventSummary}
Offene Firmenkontakte: ${LIVE.topContacts}
Pipeline: ${LIVE.pipelineSummary}
KPIs: ${LIVE.kpiSummary}

NOCH NICHT KONTAKTIERT (neue Akquise möglich):
Beauty & Nails (Kerzers), apricosmetic (Zollikofen), Kosmetik-Studio Gysel (Ursula Gysel), Haar & Kosmetikstudio (Bern)

EIGENER BALANCE TEST: Noch nicht bestellt oder dokumentiert — das ist DRINGEND.
CONTENT-STATUS: Kaum Posts live — täglich 1 Post ist Nicht-Verhandelbar.
WOCHENTAG-RHYTHMUS: Mo=Wochenplanung+Analytics, Di=Telefoniere 5 Studios, Mi=Content-Batch+GHL, Do=Follow-Ups+Email, Fr=Content+neue Akquise, Sa=Lernen+Vorbereitung, So=Review+nächste Woche planen.`;

  const gen = async () => {
    setLoading(true); setTodos([]); setDone({});
    const today = new Date();
    const weekday = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"][today.getDay()];
    const dateFormatted = today.toLocaleDateString("de-CH",{day:"2-digit",month:"2-digit",year:"numeric"});
    setDateStr(`${weekday}, ${dateFormatted}`);

    try {
      const txt = await ai(`${SITUATION}

Heute ist ${weekday}, ${dateFormatted}.

Generiere GENAU 3 Tages-Aufgaben für Yannick. Die Aufgaben müssen:
1. Zur heutigen Wochentag-Priorität passen
2. KONKRET und SOFORT ausführbar sein — keine vagen Formulierungen
3. Für Kontakt-Aufgaben: EXAKTEN Kontaktnamen + FERTIG FORMULIERTEN Nachrichtentext enthalten
4. Für Content-Aufgaben: EXAKTEN Hook + Platform angeben
5. Die 3 Nicht-Verhandelbaren berücksichtigen (Gespräch + Content + GHL)

WICHTIG: Rotiere die Kontakte — nicht jeden Tag dieselben. Nutze die Liste der angeschriebenen Studios und priorisiere nach: Event-Follow-Up > Telefonische Nachfassung > Neue Akquise.

Format (EXAKT — keine Abweichung):
NR: 1
KATEGORIE: GESPRÄCH|CONTENT|SYSTEM|AKQUISE
AUFGABE: [max 12 Wörter — präzise Action]
KONTAKT: [Name + Firma wenn Kontakt-Aufgabe, sonst leer]
TEXT: [fertig formulierter Nachrichtentext oder Voiceover-Hook — kopierfertig]
WARUM: [ein Satz, max 10 Wörter]
---
NR: 2
[...]
---
NR: 3
[...]
---`);

      const raw = txt.split("---").filter(x => x.trim());
      const parsed = raw.map((b, i) => {
        const L = b.trim().split("\n");
        let nr = String(i+1), kat = "", aufgabe = "", kontakt = "", text = "", warum = "", inText = false;
        L.forEach(l => {
          if(l.startsWith("NR:"))        { nr      = l.replace("NR:","").trim(); inText=false; }
          else if(l.startsWith("KATEGORIE:")) { kat = l.replace("KATEGORIE:","").trim(); inText=false; }
          else if(l.startsWith("AUFGABE:"))  { aufgabe= l.replace("AUFGABE:","").trim(); inText=false; }
          else if(l.startsWith("KONTAKT:"))  { kontakt= l.replace("KONTAKT:","").trim(); inText=false; }
          else if(l.startsWith("TEXT:"))     { text   = l.replace("TEXT:","").trim(); inText=true; }
          else if(l.startsWith("WARUM:"))    { warum  = l.replace("WARUM:","").trim(); inText=false; }
          else if(inText && l.trim())         { text  += " " + l.trim(); }
        });
        return { id:i, nr, kat, aufgabe, kontakt, text, warum };
      }).filter(t => t.aufgabe).slice(0,3);

      setTodos(parsed);
    } catch(e) {
      setTodos([{id:0,nr:"!",kat:"FEHLER",aufgabe:"Fehler: "+e.message,kontakt:"",text:"Bitte nochmals versuchen.",warum:""}]);
    }
    setLoading(false);
  };

  // Auto-generate on mount
  useState(() => { gen(); }, []);

  const KAT_CFG = {
    "GESPRÄCH": { bg:"#fef2f2", c:"#dc2626", dot:"#ef4444", icon:"🗣" },
    "CONTENT":  { bg:"#eff6ff", c:"#2563eb", dot:"#3b82f6", icon:"📱" },
    "SYSTEM":   { bg:"#f0fdf4", c:"#16a34a", dot:"#22c55e", icon:"⚙️" },
    "AKQUISE":  { bg:"#faf5ff", c:"#7c3aed", dot:"#a78bfa", icon:"🎯" },
    "FEHLER":   { bg:"#fef2f2", c:"#dc2626", dot:"#ef4444", icon:"❌" },
  };

  const doneN = Object.values(done).filter(Boolean).length;
  const allDone = todos.length > 0 && doneN === todos.length;

  return <div>
    {/* Header */}
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",background:"#f0fdf8",border:"1px solid #d1fae5",borderRadius:10,padding:"11px 14px",marginBottom:14}}>
      <div>
        <div style={{fontSize:13,fontWeight:700,color:G}}>{dateStr||"Heute"}</div>
        <div style={{fontSize:11,color:"#6b7280",marginTop:1}}>Council-Strategie · Konversationen zuerst · Auto-generiert</div>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:10}}>
        {todos.length>0&&<div style={{fontSize:13,fontWeight:700,color:allDone?"#16a34a":G}}>{doneN}/3 ✓</div>}
        <button onClick={gen} disabled={loading} style={{padding:"5px 12px",borderRadius:8,fontSize:11,fontWeight:700,border:"1.5px solid "+G,background:"#fff",color:G,cursor:"pointer",opacity:loading?0.6:1}}>
          {loading?<><Spin/>...</>:"↺ Neu"}
        </button>
      </div>
    </div>

    {/* Loading */}
    {loading&&<div style={{padding:"20px",textAlign:"center",color:"#6b7280",fontSize:13}}>
      <Spin/>Agent analysiert Situation und plant deinen Tag...
    </div>}

    {/* Todos */}
    {todos.length>0&&<div style={{display:"flex",flexDirection:"column",gap:10}}>
      {todos.map((t,i)=>{
        const kc = KAT_CFG[t.kat]||KAT_CFG["SYSTEM"];
        const isDone = done[t.id];
        return (
          <div key={t.id} style={{border:"1.5px solid",borderColor:isDone?"#e5e7eb":kc.dot,borderRadius:12,overflow:"hidden",background:"#fff",opacity:isDone?0.7:1,transition:"all .2s"}}>
            {/* Task header */}
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",borderBottom:"1px solid #f9fafb"}}>
              <div onClick={()=>setDone(d=>({...d,[t.id]:!d[t.id]}))}
                style={{width:24,height:24,borderRadius:"50%",border:"2px solid",borderColor:isDone?G:kc.dot,background:isDone?G:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0,transition:"all .2s"}}>
                {isDone&&<span style={{color:"#fff",fontSize:11,fontWeight:700}}>✓</span>}
                {!isDone&&<span style={{fontSize:10,fontWeight:700,color:kc.c}}>{t.nr}</span>}
              </div>
              <div style={{flex:1}}>
                <div style={{fontSize:13,fontWeight:700,color:isDone?"#9ca3af":"#111",textDecoration:isDone?"line-through":"none"}}>{t.aufgabe}</div>
                {t.kontakt&&<div style={{fontSize:11,color:kc.c,marginTop:2,fontWeight:600}}>→ {t.kontakt}</div>}
              </div>
              <span style={{fontSize:10,padding:"3px 9px",borderRadius:10,background:kc.bg,color:kc.c,fontWeight:700,flexShrink:0}}>{kc.icon} {t.kat}</span>
            </div>
            {/* Fertige Nachricht / Text */}
            {t.text&&<div style={{padding:"10px 14px",background:"#fafafa",borderBottom:"1px solid #f3f4f6"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                <div style={{fontSize:12,lineHeight:1.75,color:"#374151",fontStyle:"italic",flex:1}}>
                  "{t.text}"
                </div>
                <CopyBtn text={t.text}/>
              </div>
            </div>}
            {/* Warum */}
            {t.warum&&<div style={{padding:"7px 14px",background:"#fff"}}>
              <span style={{fontSize:11,color:"#9ca3af"}}>💡 {t.warum}</span>
            </div>}
          </div>
        );
      })}
    </div>}

    {/* All done celebration */}
    {allDone&&<div style={{marginTop:12,padding:"14px",background:"#f0fdf8",border:"1px solid #d1fae5",borderRadius:10,textAlign:"center"}}>
      <div style={{fontSize:20,marginBottom:4}}>🎉</div>
      <div style={{fontSize:13,fontWeight:700,color:G}}>Alle 3 erledigt — starker Tag!</div>
      <div style={{fontSize:11,color:"#6b7280",marginTop:4}}>Morgen früh automatisch neue Aufgaben generieren.</div>
    </div>}

    {/* Non-negotiables reminder */}
    <div style={{marginTop:14,padding:"10px 14px",background:"#fafafa",borderRadius:10,border:"1px solid #f3f4f6"}}>
      <div style={{fontSize:10,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:7}}>Täglich Nicht-Verhandelbar — Council-Verdict</div>
      {[
        {icon:"🗣",t:"1 echtes Gespräch",s:"Anruf, DM oder persönliches Treffen"},
        {icon:"📱",t:"1 Faceless Post live",s:"TikTok/Instagram via Production Mode"},
        {icon:"📊",t:"GHL-Leads innerhalb 4h",s:"Kein Lead darf kalt werden"},
      ].map((r,i)=>(
        <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:i<2?"1px solid #f3f4f6":"none"}}>
          <span style={{fontSize:14}}>{r.icon}</span>
          <div>
            <div style={{fontSize:12,fontWeight:600,color:"#374151"}}>{r.t}</div>
            <div style={{fontSize:10,color:"#9ca3af"}}>{r.s}</div>
          </div>
        </div>
      ))}
    </div>
  </div>;
}


// ══════════════════════════════════════════════════════════════════════════════
// 3. KPI ANALYSE AGENT
// ══════════════════════════════════════════════════════════════════════════════
function KpiAgent() {
  const [v,setV]=useState({kunden:3,partner:0,follower:240,posts:5,calls:2,umsatz:180,leads:8,conversion:12});
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const upd=(k,val)=>setV(prev=>({...prev,[k]:val}));
  const fields=[
    [{id:"kunden",l:"👥 Aktive Kunden"},{id:"partner",l:"🤝 Partner"},{id:"umsatz",l:"💰 CHF/Monat"}],
    [{id:"follower",l:"📱 Followers total"},{id:"posts",l:"📸 Posts/Woche"},{id:"calls",l:"📞 Calls/Woche"}],
    [{id:"leads",l:"📧 Leads/Monat"},{id:"conversion",l:"% Conversion"},{}],
  ];
  const gen=useCallback(async()=>{
    // Sync to LIVE before analysis
    LIVE.kpis = {kunden:v.kunden,partner:v.partner,follower:v.follower,posts:v.posts,calls:v.calls,umsatz:v.umsatz,leads:v.leads,conversion:v.conversion};
    setLoading(true);setOut("");
    try{setOut(await ai(`KPI-Analyse Cellunity/Zinzino:
Kunden:${v.kunden} | Partner:${v.partner} | Umsatz:CHF${v.umsatz} | Follower:${v.follower} | Posts/Wo:${v.posts} | Calls/Wo:${v.calls} | Leads/Mo:${v.leads} | Conversion:${v.conversion}%

Strukturiere:
**📍 Status:** Phase + ehrliche Einschätzung (2 Sätze)
**🚨 Grösster Engpass:** ein Problem, direkt benannt
**⚡ Quick Win diese Woche:** 1 Massnahme, konkret, messbar
**🎯 Nächste 30 Tage:** realistische Zielzahlen pro KPI
**📈 Auf dem Weg zu CHF 1000/Mo fehlt:** was genau?
Direkt, ehrlich, ohne Schönfärberei.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[v]);
  return <div>
    {fields.map((row,ri)=><div key={ri} style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:10}}>
      {row.map((f,fi)=>f.id?<div key={fi} style={s.kpiCell}>
        <div style={s.kpiLbl}>{f.l}</div>
        <input type="number" value={v[f.id]} onChange={e=>upd(f.id,e.target.value)} style={s.kpiInp}/>
      </div>:<div key={fi}/>)}
    </div>)}
    <Btn onClick={gen} loading={loading} label="KPIs analysieren" icon="📊"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. RECRUITING AGENT
// ══════════════════════════════════════════════════════════════════════════════
function RecruitAgent() {
  const [profil,setProfil]=useState("Angestellte/r mit Jobfrustration");
  const [kanal,setKanal]=useState("WhatsApp DM");
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const profile=["Angestellte/r mit Jobfrustration","Mutter/Vater sucht Nebeneinkommen","Fitnesstrainer/Ernährungsberater","Unternehmer/in","Social-Media-affine Person","Bestehende/r Zinzino-Kunde/in"];
  const kanale=["WhatsApp DM","Instagram DM","Telefon-Opener","LinkedIn","Persönlich","Email"];
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Erstelle 3 Recruiting-Nachrichten für Zinzino/Cellunity Partner-Gewinnung.
Zielprofil: ${profil} | Kanal: ${kanal}

Für jede Nachricht:
VERSION: [1/2/3 + Stilname z.B. "Direkt" / "Neugier" / "Empfehlung"]
NACHRICHT:
[fertige Nachricht, authentisch, kein Spam-Ton, max 80 Wörter]
WARUM: [kurze Taktik-Erklärung]
---
Kein MLM-Klischee. Ehrlich, persönlich, test-basiert.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[profil,kanal]);
  return <div>
    <Label>Zielprofil</Label>
    <Chips options={profile} value={profil} onChange={setProfil}/>
    <Label>Kanal</Label>
    <Chips options={kanale} value={kanal} onChange={setKanal}/>
    <Btn onClick={gen} loading={loading} label="Recruiting-Nachrichten erstellen" icon="🎯"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 5. EINWAND-AGENT
// ══════════════════════════════════════════════════════════════════════════════
function ObjAgent() {
  const [einwand,setEinwand]=useState("Das ist doch MLM / Pyramide");
  const [kontext,setKontext]=useState("Partner-Gespräch");
  const presets=["Das ist doch MLM / Pyramide","Keine Zeit dafür","Zu teuer","Funktioniert eh nicht","Ich kenne schon genug solche Angebote","Ich muss das mit meiner Frau/Mann besprechen","Zeig mir erst Beweise","Omega-3 bekomme ich günstiger im Laden"];
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Einwandbehandlung für Zinzino/Cellunity.
Einwand: "${einwand}" | Kontext: ${kontext}

Antworte mit:
**🎯 Einwand verstehen:** Was steckt wirklich dahinter?
**💬 Antwort (gesprochene Sprache):** [fertige Antwort, 3-5 Sätze, ruhig, nicht defensiv]
**🔄 Gegenfrage:** [eine offene Frage die weiterbringt]
**⚡ Variante 2 (kürzer):** [30-Wort-Version für schnelle Situation]

Kein "Aber...", kein Rechtfertigen. Empathisch, selbstsicher, ehrlich.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[einwand,kontext]);
  return <div>
    <Label>Einwand — Schnellauswahl</Label>
    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
      {presets.map(p=><button key={p} onClick={()=>setEinwand(p)} style={{...s.ghostBtn,fontSize:11,borderColor:einwand===p?G:"#e5e7eb",color:einwand===p?G:"#6b7280"}}>{p}</button>)}
    </div>
    <Label>Eigener Einwand</Label>
    <TA value={einwand} onChange={setEinwand} placeholder="Einwand eingeben..." rows={2}/>
    <Label>Kontext</Label>
    <Chips options={["Partner-Gespräch","Kunden-Call","Social Comment","Persönlich"]} value={kontext} onChange={setKontext}/>
    <Btn onClick={gen} loading={loading} label="Einwand behandeln" icon="🛡"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 6. CALL SCRIPT AGENT
// ══════════════════════════════════════════════════════════════════════════════
function CallAgent() {
  const [typ,setTyp]=useState("Kunden-Erstgespräch");
  const [info,setInfo]=useState("");
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Erstelle ein vollständiges Gesprächsskript für Zinzino/Cellunity.
Call-Typ: ${typ}${info?` | Lead-Info: ${info}`:""}

Struktur (mit exaktem Wortlaut):
**ERÖFFNUNG (1 Min):** [gesprochene Begrüssung + Agenda setzen]
**QUALIFIKATION (3 Min):** [3 Fragen zum Verstehen der Situation]
**PRÄSENTATION (5 Min):** [Kern-Erklärung mit Balance Test als Proof]
**EINWÄNDE (2 Min):** [häufigste Einwände + Antworten]
**ABSCHLUSS (2 Min):** [nächster Schritt, konkret, ohne Druck]
**FOLLOW-UP:** [Was du danach sendest]

Gesprochene Sprache, ruhiger Ton, kein Verkaufsdruck.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[typ,info]);
  return <div>
    <Label>Call-Typ</Label>
    <Chips options={["Kunden-Erstgespräch","Partner-Intro Call","Balance Test Auswertung","Follow-Up Call","120-Tage Retest"]} value={typ} onChange={setTyp}/>
    <Label>Lead-Info (optional)</Label>
    <TA value={info} onChange={setInfo} placeholder="z.B. Mutter, 42, hat Müdigkeitsprobleme, kommt über Instagram..." rows={2}/>
    <Btn onClick={gen} loading={loading} label="Call-Skript erstellen" icon="📞"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 7. ONBOARDING AGENT
// ══════════════════════════════════════════════════════════════════════════════
function OnboardAgent() {
  const [typ,setTyp]=useState("Neuer Kunde");
  const [name,setName]=useState("");
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Erstelle einen Onboarding-Plan für Zinzino/Cellunity.
Typ: ${typ}${name?` | Name: ${name}`:""}

${typ==="Neuer Kunde"?`
**Tag 1:** Willkommensnachricht (fertig formuliert)
**Tag 3:** Erste Einnahme-Checkliste
**Tag 7:** Erste Nachfass-Nachricht (fertig)
**Tag 14:** Check-In (fertig formuliert)
**Tag 30:** Zwischen-Feedback
**Tag 60:** Motivation + Erinnerung
**Tag 90:** Retest-Vorbereitung (fertig formuliert)
**Tag 120:** Retest-Einladung + Ergebnisbesprechung`:
`
**Vor dem Start:** Was braucht der neue Partner?
**Woche 1:** Onboarding-Call-Struktur + Checkliste
**Woche 2:** Erste Kunden-Aktivierung
**Woche 3:** Content-System aufbauen
**Woche 4:** Erste Partner-Gespräche
**Monat 2:** Selbstständig werden — wann, wie?
**Check-In-Vorlage:** Wöchentliche Nachricht (fertig)`}

Alle Nachrichten fertig formuliert, WhatsApp-freundlich, kein Hype.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[typ,name]);
  return <div>
    <Label>Onboarding-Typ</Label>
    <Chips options={["Neuer Kunde","Neuer Partner"]} value={typ} onChange={setTyp}/>
    <Label>Name (optional, für persönlichere Nachrichten)</Label>
    <TA value={name} onChange={setName} placeholder="z.B. Anna" rows={1}/>
    <Btn onClick={gen} loading={loading} label="Onboarding-Plan erstellen" icon="🎓"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 8. INCOME PLANNER
// ══════════════════════════════════════════════════════════════════════════════
function IncomeAgent() {
  const [v,setV]=useState({kunden:10,partner:2,teamkunden:15,autoorder:80,monate:6});
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const upd=(k,val)=>setV(p=>({...p,[k]:val}));
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Einkommensplanung Zinzino/Cellunity (Schweiz):
Eigene Kunden: ${v.kunden} | Eigene Partner: ${v.partner} | Team-Kunden total: ${v.teamkunden} | Auto-Order Rate: ${v.autoorder}% | Zeitraum: ${v.monate} Monate

Berechne:
**💰 Aktuelles monatliches Einkommen:** [CHF, aufgeschlüsselt nach Quellen]
**📈 Projektion in ${v.monate} Monaten:** [realistisches Szenario]
**🎯 Weg zu CHF 1000/Monat:** [fehlende Kunden/Partner + Zeitplan]
**🎯 Weg zu CHF 3000/Monat:** [Team-Aufbau-Plan]
**⚡ Wichtigste Hebel:** welche 2 Aktionen haben den grössten Einkommens-Impact?
**📊 Breakeven-Analyse:** ab wann deckt das Business die eigenen Produktkosten?

Basiert auf Zinzino-Vergütungsplan: 7.5% Teamkommission, Kunden-Bonus, Auto-Order-Credits.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[v]);
  const fields=[{id:"kunden",l:"👥 Eigene Kunden"},{id:"partner",l:"🤝 Eigene Partner"},{id:"teamkunden",l:"🏆 Team-Kunden total"},{id:"autoorder",l:"🔄 Auto-Order %"},{id:"monate",l:"📅 Horizont (Monate)"}];
  return <div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:14}}>
      {fields.map(f=><div key={f.id} style={s.kpiCell}>
        <div style={s.kpiLbl}>{f.l}</div>
        <input type="number" value={v[f.id]} onChange={e=>upd(f.id,e.target.value)} style={s.kpiInp}/>
      </div>)}
    </div>
    <Btn onClick={gen} loading={loading} label="Einkommen berechnen" icon="💰"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 9. EMAIL SEQUENZ AGENT
// ══════════════════════════════════════════════════════════════════════════════
function EmailAgent() {
  const [funnel,setFunnel]=useState("Kunden-Funnel A");
  const [email,setEmail]=useState("1");
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Schreibe Email ${email} für den Zinzino/Cellunity ${funnel}.
${funnel==="Kunden-Funnel A"?`Kunden-Emails: 1=Guide-Lieferung, 2=Omega-3-Wissen, 3=Balance Test erklärt, 4=Häufige Fehler, 5=Soziale Beweise, 6=FAQ, 7=Letzter Aufruf`:`Partner-Emails: 1=Guide+Vorstellung, 2=Das Modell erklärt, 3=Was erfolgreiche Partner unterscheidet, 4=Einwände direkt, 5=Flexibilität+Realismus, 6=Nachdenkfrage, 7=Letzter Hinweis`}

Format:
**BETREFF:** [max 8 Wörter, Neugierde weckend]
**PREHEADER:** [max 12 Wörter]
**EMAIL:**
[vollständiger Email-Text, persönlich, max 200 Wörter, CTA am Ende]

Kein Spam-Ton. Warm, ehrlich, persönlich. Swiss/DACH-Stil.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[funnel,email]);
  return <div>
    <Label>Funnel</Label>
    <Chips options={["Kunden-Funnel A","Partner-Funnel B"]} value={funnel} onChange={setFunnel}/>
    <Label>Email Nummer</Label>
    <Chips options={["1","2","3","4","5","6","7"]} value={email} onChange={setEmail}/>
    <Btn onClick={gen} loading={loading} label="Email generieren" icon="✉️"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 10. TEAM COACH AGENT
// ══════════════════════════════════════════════════════════════════════════════
function CoachAgent() {
  const [situation,setSituation]=useState("");
  const [thema,setThema]=useState("Motivation & Mindset");
  const presets=["Mein Partner ist nach 2 Wochen inaktiv","Wie führe ich mein Team als Leader?","Mein Downline postet nicht mehr","Wie motiviere ich ohne Druck?","Wie halte ich Team-Calls spannend?"];
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Team-Coaching für Zinzino/Cellunity Leader.
Thema: ${thema}${situation?` | Situation: ${situation}`:""}

Antworte als erfahrener NM-Coach:
**🎯 Kernproblem:** was ist wirklich los?
**💡 Sofort-Massnahme:** was machst du HEUTE?
**🗣 Exaktes Gespräch:** fertig formulierte Worte für die Situation
**📋 System-Fix:** was ändert sich langfristig in deiner Führung?
**🏆 Leader-Prinzip:** welches Führungsprinzip gilt hier?`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[thema,situation]);
  return <div>
    <Label>Thema</Label>
    <Chips options={["Motivation & Mindset","Team-Führung","Inaktive Partner","Konflikt im Team","Skalierung","Selbst-Disziplin"]} value={thema} onChange={setThema}/>
    <Label>Situation (optional)</Label>
    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
      {presets.map(p=><button key={p} onClick={()=>setSituation(p)} style={{...s.ghostBtn,fontSize:11}}>{p}</button>)}
    </div>
    <TA value={situation} onChange={setSituation} placeholder="Beschreibe deine Situation oder dein Team-Problem..." rows={3}/>
    <Btn onClick={gen} loading={loading} label="Coaching starten" icon="🏆"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 11. OUTREACH DM AGENT
// ══════════════════════════════════════════════════════════════════════════════
function OutreachAgent() {
  const [ziel,setZiel]=useState("Neue Kunden gewinnen");
  const [kanal,setKanal]=useState("Instagram DM");
  const [kontext,setKontext]=useState("");
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    setLoading(true);setOut("");
    try{setOut(await ai(`Outreach-Nachrichten für Zinzino/Cellunity, ${kanal}.
Ziel: ${ziel}${kontext?` | Kontext: ${kontext}`:""}

Erstelle 3 Outreach-Varianten:
VARIANTE: [Name der Strategie]
NACHRICHT:
[fertige Nachricht, max 60 Wörter, natürlich, kein Spam]
FOLLOW-UP (3 Tage später):
[kurze Folgenachricht wenn keine Antwort]
---
Kein Copy-Paste-MLM-Ton. Persönlich, neugierig machend, wertorientiert.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[ziel,kanal,kontext]);
  return <div>
    <Label>Ziel</Label>
    <Chips options={["Neue Kunden gewinnen","Partner rekrutieren","Warme Liste reaktivieren","Event-Einladung"]} value={ziel} onChange={setZiel}/>
    <Label>Kanal</Label>
    <Chips options={["Instagram DM","WhatsApp","LinkedIn","Telefon","Persönlich"]} value={kanal} onChange={setKanal}/>
    <Label>Kontext (optional)</Label>
    <TA value={kontext} onChange={setKontext} placeholder="z.B. Person folgt mir auf Instagram, mag Fitness-Posts, hat 2 Kinder..." rows={2}/>
    <Btn onClick={gen} loading={loading} label="Outreach-Nachrichten erstellen" icon="💬"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 12. STRATEGIE AGENT
// ══════════════════════════════════════════════════════════════════════════════
function StratAgent() {
  const [input,setInput]=useState("");
  const presets=["Ich starte neu, was zuerst?","Keine Views trotz täglichem Posten","Wie komme ich auf CHF 1000/Monat?","Wie baue ich mein erstes Team?","Was ist mein nächster Leader-Level-Schritt?"];
  const [loading,setLoading]=useState(false);
  const [out,setOut]=useState("");
  const gen=useCallback(async()=>{
    if(!input.trim())return;
    setLoading(true);setOut("");
    try{setOut(await ai(`Strategie-Analyse Cellunity/Zinzino Leader-Entwicklung.
Situation/Frage: ${input}

**🔍 Diagnose:** Was ist das eigentliche Problem?
**⚡ Diese Woche:** 3 konkrete Aktionen (SMART formuliert)
**📅 30-Tage-Sprint:** was sich systemisch ändern muss
**🎯 90-Tage-Ziel:** realistisches Meilenstein mit Zahlen
**📊 Messung:** Welche KPIs zeigen ob du auf Kurs bist?
**💡 Leader-Insight:** eine wichtige Erkenntnis die die meisten übersehen

Bezug auf Dual-Funnel, Content-System, GoHighLevel.`));}
    catch(e){setOut("Fehler: "+e.message);}
    setLoading(false);
  },[input]);
  return <div>
    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
      {presets.map(p=><button key={p} onClick={()=>setInput(p)} style={{...s.ghostBtn,fontSize:11}}>{p}</button>)}
    </div>
    <TA value={input} onChange={setInput} placeholder="Deine Situation oder Frage eingeben..." rows={3}/>
    <Btn onClick={gen} loading={loading} disabled={!input.trim()} label="Strategie analysieren" icon="🧠"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 13. WARMLISTE AGENT
// ══════════════════════════════════════════════════════════════════════════════
const WARMLISTE_PARTNER = [
  {name:"Carole Blatter",info:"Pflegerin in psychiatrischer Klinik",notiz:""},
  {name:"Savo Hertig",info:"Betreibt Fitnessstudio savo.ch",notiz:""},
  {name:"Jonas Wallner",info:"Osteopath, über Aurum kennengelernt",notiz:""},
  {name:"Samuel Büchel",info:"Therapeut, über Aurum kennengelernt",notiz:""},
  {name:"Kokilan Thevaraia",info:"Fitnessfreak, gesundheitsaffin",notiz:"Steht gerne vor der Kamera, sehr umgänglich"},
  {name:"Adrian Torokov",info:"Kollege, trainiert gerne, fühlt sich fit",notiz:""},
  {name:"Jeanette Schulthess",info:"Macht schon Network, bei Aurum gearbeitet",notiz:""},
  {name:"Jan Schumacher",info:"Fitnessstudio in Zürich",notiz:""},
  {name:"Andrea Fuhrer",info:"Eigene Fusspflegepraxis",notiz:""},
  {name:"Dominique Nyffenegger",info:"Physiotherapeut SC Bern",notiz:""},
  {name:"Jonas Bamert",info:"Stiefbruder, Psychotherapeut",notiz:""},
  {name:"Simone Aeschbach",info:"Psychiaterin, Kundin bei Aurum",notiz:""},
  {name:"Nudlä",info:"Kollegin der Freundin, hat Test gemacht",notiz:"Sehr skeptisch"},
  {name:"Romana Perrone",info:"Bietet Fitness & Circuit Training an",notiz:""},
  {name:"Sarah Boyd",info:"Bekannte aus Nashville",notiz:""},
  {name:"Simon Egenschwiler",info:"LinkedIn, Gesundheitsbereich",notiz:""},
  {name:"Stefan Schwiter",info:"Personal Trainer, Online Business, CH Nati",notiz:""},
  {name:"Marco Blatter",info:"Hat ADHS (gemäss Freundin)",notiz:""},
  {name:"Beat Künzi",info:"Arzt, trainiert bei Aurum",notiz:""},
  {name:"Peter Josi",info:"Vater, benötigt Omega-3",notiz:""},
  {name:"Adrian Krebs",info:"Onkel, immer gestresst",notiz:""},
  {name:"Corina Lüssi",info:"Immer Schmerzen, viele mentale Probleme",notiz:""},
  {name:"Celine",info:"Biohacking-Enthusiastin",notiz:""},
  {name:"Meret Krebs",info:"Cousine, gesundheitsbewusst",notiz:""},
  {name:"Lena Krebs",info:"Cousine, Krankenschwester",notiz:""},
  {name:"Sergio Fontana",info:"Lebt in den USA",notiz:""},
  {name:"Patrick Hemmann",info:"Geschäftspartner (anderer Bereich)",notiz:""},
  {name:"Mike Ludwig",info:"Macht diverses, u.a. Lifeplus",notiz:""},
  {name:"Tobias Hackl",info:"Aurum Basel",notiz:""},
  {name:"Pascal Hostettler",info:"Träumt von grossem Einkommen",notiz:""},
];
const WARMLISTE_KUNDEN = [
  {name:"Roman Josi",info:"Sportler, Bruder",notiz:""},
  {name:"Ellie Josi",info:"Schwägerin, gesundheitsbewusst",notiz:""},
];

const STATUS_CFG = {
  offen:   {label:"Offen",     bg:"#f3f4f6", c:"#6b7280",  dot:"#d1d5db"},
  kontakt: {label:"Kontaktiert",bg:"#fffbeb", c:"#d97706",  dot:"#f59e0b"},
  termin:  {label:"Termin",    bg:"#eff6ff", c:"#2563eb",  dot:"#3b82f6"},
  partner: {label:"✓ Partner", bg:"#f0fdf4", c:"#16a34a",  dot:"#22c55e"},
  nein:    {label:"Kein Int.", bg:"#fef2f2", c:"#dc2626",  dot:"#ef4444"},
};

function WarmlisteAgent() {
  const [tab,setTab]=useState("partner");
  const [filter,setFilter]=useState("alle");
  const [status,setStatus]=useState({});
  const [msgs,setMsgs]=useState({});
  const [loading,setLoading]=useState({});
  const [expanded,setExpanded]=useState({});
  const [search,setSearch]=useState("");

  const list = tab==="partner" ? WARMLISTE_PARTNER : WARMLISTE_KUNDEN;

  const getStatus=(name)=>status[name]||"offen";
  const setS=(name,val)=>setStatus(p=>({...p,[name]:val}));
  const toggleExp=(name)=>setExpanded(p=>({...p,[name]:!p[name]}));

  const filtered = list.filter(c=>{
    const st=getStatus(c.name);
    const matchFilter = filter==="alle" || st===filter;
    const matchSearch = !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.info.toLowerCase().includes(search.toLowerCase());
    return matchFilter && matchSearch;
  });

  const counts = Object.fromEntries(
    Object.keys(STATUS_CFG).map(k=>[k, list.filter(c=>getStatus(c.name)===k).length])
  );
  const openCount = list.filter(c=>getStatus(c.name)==="offen").length;

  const genMsg = useCallback(async(contact)=>{
    setLoading(p=>({...p,[contact.name]:true}));
    try {
      const isPartner = tab==="partner";
      const txt = await ai(`Schreibe eine personalisierte WhatsApp-Nachricht für die Warmliste (Zinzino/Cellunity).

Person: ${contact.name}
Hintergrund: ${contact.info}${contact.notiz?` | Zusatz: ${contact.notiz}`:""}
Ziel: ${isPartner?"Partner-Gespräch buchen (20 Min Call)":"Balance Test / Kunden-Gespräch buchen"}

Erstelle 2 Varianten:
VARIANTE A (direkt):
[Nachricht, max 60 Wörter, persönlich, kein MLM-Ton, nutzt den spezifischen Hintergrund der Person]

VARIANTE B (neugierig):
[Nachricht, max 50 Wörter, stellt eine Frage die zum Nachdenken anregt]

Danach:
FOLLOW-UP (nach 3 Tagen ohne Antwort):
[max 30 Wörter, leicht und ohne Druck]

Auf Deutsch. Kein Hype. Klingt wie eine echte persönliche Nachricht.`);
      setMsgs(p=>({...p,[contact.name]:txt}));
      setExpanded(p=>({...p,[contact.name]:true}));
    } catch(e){
      setMsgs(p=>({...p,[contact.name]:"Fehler: "+e.message}));
    }
    setLoading(p=>({...p,[contact.name]:false}));
  },[tab]);

  return <div>
    {/* Stats bar */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:6,marginBottom:14}}>
      {Object.entries(STATUS_CFG).map(([k,v])=>(
        <div key={k} onClick={()=>setFilter(filter===k?"alle":k)} style={{background:filter===k?v.bg:"#fafafa",border:"1.5px solid",borderColor:filter===k?v.dot:"#f3f4f6",borderRadius:9,padding:"7px 6px",textAlign:"center",cursor:"pointer"}}>
          <div style={{fontSize:15,fontWeight:700,color:filter===k?v.c:"#374151"}}>{counts[k]||0}</div>
          <div style={{fontSize:9,color:filter===k?v.c:"#9ca3af",marginTop:1,lineHeight:1.2}}>{v.label}</div>
        </div>
      ))}
    </div>

    {/* Tabs + search */}
    <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:12}}>
      <button onClick={()=>{setTab("partner");setFilter("alle");}} style={{padding:"6px 14px",borderRadius:8,fontSize:12,fontWeight:600,border:"1.5px solid",borderColor:tab==="partner"?G:"#e5e7eb",background:tab==="partner"?"#f0fdf8":"#fff",color:tab==="partner"?G:"#6b7280",cursor:"pointer"}}>
        🎯 Partner ({WARMLISTE_PARTNER.length})
      </button>
      <button onClick={()=>{setTab("kunden");setFilter("alle");}} style={{padding:"6px 14px",borderRadius:8,fontSize:12,fontWeight:600,border:"1.5px solid",borderColor:tab==="kunden"?G:"#e5e7eb",background:tab==="kunden"?"#f0fdf8":"#fff",color:tab==="kunden"?G:"#6b7280",cursor:"pointer"}}>
        👥 Kunden ({WARMLISTE_KUNDEN.length})
      </button>
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Suchen..." style={{marginLeft:"auto",padding:"6px 10px",border:"1px solid #e5e7eb",borderRadius:8,fontSize:12,width:130}}/>
    </div>

    {/* Progress bar */}
    {tab==="partner"&&(
      <div style={{marginBottom:12}}>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:"#6b7280",marginBottom:4}}>
          <span>Fortschritt zur ersten Runde (Ziel: alle kontaktiert)</span>
          <span style={{color:G,fontWeight:600}}>{WARMLISTE_PARTNER.length-openCount}/{WARMLISTE_PARTNER.length}</span>
        </div>
        <div style={{height:6,background:"#f3f4f6",borderRadius:3,overflow:"hidden"}}>
          <div style={{height:"100%",background:G,borderRadius:3,width:`${((WARMLISTE_PARTNER.length-openCount)/WARMLISTE_PARTNER.length)*100}%`,transition:"width .3s"}}/>
        </div>
      </div>
    )}

    {/* Contact list */}
    <div style={{border:"1px solid #f3f4f6",borderRadius:12,overflow:"hidden"}}>
      {filtered.length===0&&<div style={{padding:20,textAlign:"center",color:"#9ca3af",fontSize:13}}>Keine Kontakte gefunden</div>}
      {filtered.map((c,i)=>{
        const st=getStatus(c.name);
        const sc=STATUS_CFG[st];
        const isExp=expanded[c.name];
        const msg=msgs[c.name];
        const isLoading=loading[c.name];
        return (
          <div key={c.name} style={{borderBottom:i<filtered.length-1?"1px solid #f9fafb":"none"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"11px 14px",background:"#fff"}}>
              {/* Avatar */}
              <div style={{width:34,height:34,borderRadius:"50%",background:"#f0fdf8",border:"1.5px solid #d1fae5",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:G,flexShrink:0}}>
                {c.name.split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase()}
              </div>
              {/* Info */}
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:600,color:"#111",lineHeight:1.3}}>{c.name}</div>
                <div style={{fontSize:11,color:"#6b7280",lineHeight:1.4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.info}</div>
              </div>
              {/* Status picker */}
              <select value={st} onChange={e=>setS(c.name,e.target.value)}
                style={{fontSize:11,padding:"3px 6px",border:"1px solid",borderColor:sc.dot,borderRadius:7,background:sc.bg,color:sc.c,cursor:"pointer",flexShrink:0}}>
                {Object.entries(STATUS_CFG).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
              </select>
              {/* Message btn */}
              <button onClick={()=>msg?toggleExp(c.name):genMsg(c)} style={{padding:"4px 10px",borderRadius:7,fontSize:11,fontWeight:600,border:"1px solid",borderColor:G,background:msg?"#f0fdf8":"#fff",color:G,cursor:"pointer",flexShrink:0,minWidth:60}}>
                {isLoading?<Spin/>:msg?(isExp?"▲ Text":"▼ Text"):"✍️ DM"}
              </button>
            </div>
            {/* Expanded message */}
            {isExp&&msg&&(
              <div style={{padding:"0 14px 12px 14px",background:"#fafafa"}}>
                {c.notiz&&<div style={{fontSize:11,color:"#9ca3af",marginBottom:8,fontStyle:"italic"}}>💡 {c.notiz}</div>}
                <div style={{fontSize:12,lineHeight:1.75,color:"#374151",whiteSpace:"pre-wrap",background:"#fff",border:"1px solid #f3f4f6",borderRadius:8,padding:"10px 12px"}}>
                  {msg}
                </div>
                <div style={{display:"flex",gap:8,marginTop:8}}>
                  <CopyBtn text={msg}/>
                  <button onClick={()=>genMsg(c)} style={{...s.ghostBtn,fontSize:11}}>↺ Neu generieren</button>
                  <button onClick={()=>setS(c.name,"kontakt")} style={{...s.ghostBtn,fontSize:11,color:"#d97706",borderColor:"#f59e0b"}}>✓ Gesendet</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 14. FIRMENKUNDEN AGENT
// ══════════════════════════════════════════════════════════════════════════════

// Shared state so ToDo agent can read pending firms
const FIRMEN_STATE = { list: [] };

const FIRMEN_TYPEN = [
  // Health & Medical
  { id:"fitness",    icon:"🏋️",  label:"Fitnessstudio",         sub:"Trainer, Mitglieder, Wellness",        zinzino:"Omega-3 für Mitglieder + Performance" },
  { id:"apotheke",   icon:"💊",  label:"Apotheke",               sub:"Nahrungsergänzung, Beratung",          zinzino:"BalanceOil als empfohlenes Produkt" },
  { id:"praxis",     icon:"🏥",  label:"Arztpraxis / Physio",    sub:"Gesundheitsberufe, Empfehler",         zinzino:"Test-basierte Empfehlung an Patienten" },
  { id:"natur",      icon:"🌿",  label:"Naturheilpraxis",        sub:"Alternativmedizin, Heilpraktiker",     zinzino:"Omega-3 passt perfekt zu ganzheitlich" },
  { id:"ernaehr",    icon:"🥗",  label:"Ernährungsberater",      sub:"Coaches, Diätologen, Oecotrophologen", zinzino:"Balance Test als Diagnose-Tool" },
  // Women & Beauty
  { id:"kosmetik",   icon:"💅",  label:"Kosmetikstudio",         sub:"Beauty, Hautpflege, Nails",            zinzino:"Omega-3 für Haut von innen" },
  { id:"frauenwellness", icon:"🌸", label:"Frauen-Wellness",     sub:"Yoga, Pilates, Frauenpower",           zinzino:"Hormone, Haut, Energie — perfekter Fit" },
  { id:"hebamme",    icon:"👶",  label:"Hebamme / Mütterberatung",sub:"Schwangerschaft, Stillzeit",          zinzino:"Omega-3 in Schwangerschaft sehr relevant" },
  { id:"haarsalon",  icon:"✂️",  label:"Friseursalon / Hair",    sub:"Haircare, Beauty, Stammkunden",        zinzino:"Biotin+Omega-3 für Haare" },
  { id:"yoga",       icon:"🧘",  label:"Yoga / Meditation",      sub:"Studios, Online-Coaches, Retreats",    zinzino:"Ganzheitliche Gesundheit, Entzündung" },
  // Wellness & Spa
  { id:"wellness",   icon:"💆",  label:"Wellness / Spa",         sub:"Massagen, Dampfbad, Sauna",            zinzino:"Premium Wellness-Ergänzung" },
  { id:"massage",    icon:"🙌",  label:"Massagestudio",          sub:"Thai, Sport, Lymphdrainage",           zinzino:"Entzündungshemmung + Recovery" },
  // Sport
  { id:"sport",      icon:"⚽",  label:"Sportverein / Team",     sub:"Fussball, Leichtathletik, Schwimmen",  zinzino:"Performance + Recovery" },
  { id:"pt",         icon:"🏃",  label:"Personal Trainer",       sub:"1:1 Coaching, Online PT",              zinzino:"Empfehlung an jeden Klienten möglich" },
  // Business
  { id:"corp",       icon:"🏢",  label:"Corporate Wellness",     sub:"Unternehmen, HR, Betriebsgesundheit",  zinzino:"Mitarbeiter-Benefit, B2B-Volumen" },
  { id:"hotel",      icon:"🏨",  label:"Hotel / Resort",         sub:"Wellness-Hotels, Spa-Resorts",         zinzino:"Premium Gast-Experience" },
];

const FIRMEN_STATUS = {
  neu:      { label:"Neu",          bg:"#f3f4f6", c:"#6b7280", dot:"#d1d5db" },
  recherche:{ label:"Recherche",    bg:"#eff6ff", c:"#2563eb", dot:"#93c5fd" },
  kontakt:  { label:"Kontaktiert",  bg:"#fffbeb", c:"#d97706", dot:"#f59e0b" },
  termin:   { label:"Termin",       bg:"#f5f3ff", c:"#7c3aed", dot:"#a78bfa" },
  aktiv:    { label:"✓ Aktiv",      bg:"#f0fdf4", c:"#16a34a", dot:"#22c55e" },
  nein:     { label:"Kein Int.",    bg:"#fef2f2", c:"#dc2626", dot:"#ef4444" },
};

function FirmenkundenAgent() {
  const [firmen, setFirmen] = useState([
    // Fitnessstudios (bestehend)
    { id:1,  name:"Fitnessstudio Savo",      typ:"fitness",   kontakt:"Savo Hertig",          ort:"Bern",           notiz:"Besitzer bekannt, savo.ch",                              status:"neu"     },
    { id:2,  name:"SC Bern Physiotherapie",  typ:"praxis",    kontakt:"Dominique Nyffenegger",ort:"Bern",           notiz:"Physio, bekannt",                                        status:"neu"     },
    { id:3,  name:"Jan Schumacher Fitness",  typ:"fitness",   kontakt:"Jan Schumacher",       ort:"Zürich",         notiz:"Eigenes Fitnessstudio",                                  status:"neu"     },
    { id:4,  name:"Romana Perrone Fitness",  typ:"fitness",   kontakt:"Romana Perrone",       ort:"",               notiz:"Circuit Training, bekannt",                              status:"neu"     },
    // Kosmetikstudios Bern Stadt — angeschrieben 12. Mai
    { id:5,  name:"Ariane Kosmetik",         typ:"kosmetik",  kontakt:"Claudia Egger",        ort:"Bern",           notiz:"ariane-kosmetik.ch | Einladung 12. Mai gesendet",        status:"kontakt" },
    { id:6,  name:"Madame Beauty Institut",  typ:"kosmetik",  kontakt:"",                     ort:"Bern",           notiz:"madame-kosmetik-bern.ch | Einladung 12. Mai gesendet",   status:"kontakt" },
    { id:7,  name:"Beauty Bern",             typ:"kosmetik",  kontakt:"Pollyana",             ort:"Bern (Marzili)", notiz:"beautybern.ch | Einladung 12. Mai gesendet",             status:"kontakt" },
    { id:8,  name:"Maison Diwa",             typ:"kosmetik",  kontakt:"Ursula Diwa",          ort:"Bern",           notiz:"diwacosmetics.ch | Einladung 12. Mai gesendet",          status:"kontakt" },
    { id:9,  name:"Kosmetik Bellezza",       typ:"kosmetik",  kontakt:"",                     ort:"Bern",           notiz:"kosmetik-bellezza.ch | Einladung 12. Mai gesendet",      status:"kontakt" },
    { id:10, name:"House of Beauty",         typ:"kosmetik",  kontakt:"",                     ort:"Bern",           notiz:"houseofbeauty.ch | Einladung 12. Mai gesendet",          status:"kontakt" },
    { id:11, name:"Jaclyn Cosmetics",        typ:"kosmetik",  kontakt:"Jaclyn",               ort:"Bern",           notiz:"jaclyncosmetics.ch | Einladung 12. Mai gesendet",        status:"kontakt" },
    { id:12, name:"Art of Beauty",           typ:"kosmetik",  kontakt:"Arnela Qaja",          ort:"Bern",           notiz:"artofbeauty-bern.ch | info@artofbeauty-bern.ch",         status:"kontakt" },
    // Kosmetikstudios Region Bern — angeschrieben 12. Mai
    { id:13, name:"fine Art COSMETIC",       typ:"kosmetik",  kontakt:"Petra Cavelti",        ort:"Liebefeld-Köniz",notiz:"fineartcosmetic.ch | info@fineartcosmetic.ch",           status:"kontakt" },
    { id:14, name:"twofaces cosmetics",      typ:"kosmetik",  kontakt:"Carole Bähler",        ort:"Münsingen",      notiz:"two-faces-cosmetics.ch | cb@two-faces.ch",               status:"kontakt" },
    { id:15, name:"me time cosmetics",       typ:"kosmetik",  kontakt:"Flavia",               ort:"Ostermundigen",  notiz:"metimecosmetics.ch | persönliche Mail gesendet (Mutterschaft-Aufhänger)", status:"kontakt" },
    { id:16, name:"Beauty Solution GmbH",    typ:"kosmetik",  kontakt:"",                     ort:"Worb",           notiz:"beauty-solution.ch | Einladung 12. Mai gesendet",        status:"kontakt" },
    { id:17, name:"Carmen Roy Medical Beauty",typ:"kosmetik", kontakt:"Carmen Roy",           ort:"Thun",           notiz:"carmenroycosmetics.ch | info@carmenroycosmetics.ch",     status:"kontakt" },
    // 20 kleine Studios rund um Bern — angeschrieben 12. Mai (ohne 4 Ausnahmen)
    { id:18, name:"Kosmetikatelier Karin",    typ:"kosmetik", kontakt:"Karin",                ort:"Lyss",           notiz:"kosmetikatelier-karin.ch | Einladung 12. Mai",            status:"kontakt" },
    { id:19, name:"Cosmetic Cleopatra",       typ:"kosmetik", kontakt:"",                     ort:"Lyss",           notiz:"cosmetic-cleopatra.ch | Einladung 12. Mai",               status:"kontakt" },
    { id:20, name:"Beauté Lavande",           typ:"kosmetik", kontakt:"",                     ort:"Aarberg",        notiz:"aarberg.ch Unternehmensverzeichnis | Einladung 12. Mai",  status:"kontakt" },
    { id:21, name:"Skinwork Cosmetics",       typ:"kosmetik", kontakt:"Andrea Bircher",       ort:"Hünibach b. Thun",notiz:"skinworkcosmetics.ch | Einladung 12. Mai",              status:"kontakt" },
    { id:22, name:"SoulSecret Kosmetik",      typ:"kosmetik", kontakt:"",                     ort:"Burgdorf",       notiz:"soulsecret.studio | Einladung 12. Mai",                   status:"kontakt" },
    { id:23, name:"Schoenzeit Kosmetik",      typ:"kosmetik", kontakt:"Giulia Liberti",       ort:"Burgdorf",       notiz:"schoenzeit.ch | Einladung 12. Mai",                       status:"kontakt" },
    { id:24, name:"Brodbeck Kosmetik",        typ:"kosmetik", kontakt:"",                     ort:"Hofstetten b. Thun",notiz:"brodbeck-kosmetik.ch | Einladung 12. Mai",            status:"kontakt" },
    { id:25, name:"La belle étoile",          typ:"kosmetik", kontakt:"",                     ort:"Thun",           notiz:"belle-etoile-thun.ch | Einladung 12. Mai",                status:"kontakt" },
    { id:26, name:"Asura Kosmetik",           typ:"kosmetik", kontakt:"",                     ort:"Urtenen-Schönbühl",notiz:"asura.ch | Einladung 12. Mai",                         status:"kontakt" },
    { id:27, name:"Beauty & Co.",             typ:"kosmetik", kontakt:"Anh",                  ort:"Steffisburg",    notiz:"Treatwell | Einladung 12. Mai",                           status:"kontakt" },
    { id:28, name:"Michèle Cosmetic",         typ:"kosmetik", kontakt:"Michèle",              ort:"Bern Altstadt",  notiz:"michele-cosmetic.ch | Einladung 12. Mai",                 status:"kontakt" },
    { id:29, name:"Visart Cosmetics",         typ:"kosmetik", kontakt:"Yvonne Grossenbacher", ort:"Bern",           notiz:"visartcosmetics.ch | Einladung 12. Mai",                  status:"kontakt" },
    { id:30, name:"touchée",                  typ:"kosmetik", kontakt:"",                     ort:"Bern Altstadt",  notiz:"local.ch | Einladung 12. Mai",                            status:"kontakt" },
    { id:31, name:"Purabelle Cosmetics",      typ:"kosmetik", kontakt:"",                     ort:"Bern",           notiz:"@purabellecosmetics Instagram | Einladung 12. Mai",       status:"kontakt" },
    { id:32, name:"CCKosmetik",               typ:"kosmetik", kontakt:"",                     ort:"Bern",           notiz:"@cckosmetik_bern Instagram | Einladung 12. Mai",          status:"kontakt" },
    { id:33, name:"Studio Belleza",           typ:"kosmetik", kontakt:"Anny Nyffenegger",     ort:"Bern Ostring",   notiz:"studiobelleza.ch | Einladung 12. Mai",                    status:"kontakt" },
    // Noch nicht angeschrieben (Ausnahmen)
    { id:34, name:"Beauty & Nails",           typ:"kosmetik", kontakt:"",                     ort:"Kerzers",        notiz:"beautynails-murten.ch | noch nicht angeschrieben",        status:"neu"     },
    { id:35, name:"apricosmetic",             typ:"kosmetik", kontakt:"",                     ort:"Zollikofen",     notiz:"apricosmetic.ch | noch nicht angeschrieben",              status:"neu"     },
    { id:36, name:"Kosmetik-Studio Gysel",    typ:"kosmetik", kontakt:"Ursula Gysel",         ort:"Zollikofen",     notiz:"kosmetik-studio-gysel.ch | noch nicht angeschrieben",     status:"neu"     },
    { id:37, name:"Haar & Kosmetikstudio",    typ:"kosmetik", kontakt:"",                     ort:"Bern",           notiz:"haarundkosmetikstudio.ch | noch nicht angeschrieben",     status:"neu"     },
  ]);
  const [showAdd,   setShowAdd]   = useState(false);
  const [newFirma,  setNewFirma]  = useState({ name:"", typ:"fitness", kontakt:"", ort:"", notiz:"" });
  const [msgs,      setMsgs]      = useState({});
  const [loading,   setLoading]   = useState({});
  const [expanded,  setExpanded]  = useState({});
  const [filter,    setFilter]    = useState("alle");
  const [aiTyp,     setAiTyp]     = useState("pitch");
  const [search,    setSearch]    = useState("");

  // ── AUTO-SEARCH state ──────────────────────────────────────────────────────
  const [searchTyp,   setSearchTyp]   = useState("fitness");
  const [searchOrt,   setSearchOrt]   = useState("Bern");
  const [searching,   setSearching]   = useState(false);
  const [searchLog,   setSearchLog]   = useState("");
  const [searchCount, setSearchCount] = useState(0);

  FIRMEN_STATE.list = firmen; LIVE.firmen = firmen;

  const counts = Object.fromEntries(
    Object.keys(FIRMEN_STATUS).map(k=>[k, firmen.filter(f=>f.status===k).length])
  );
  const activeCount  = firmen.filter(f=>f.status==="aktiv").length;
  const pendingCount = firmen.filter(f=>["neu","recherche","kontakt","termin"].includes(f.status)).length;

  const filtered = firmen.filter(f => {
    const mf = filter==="alle" || f.status===filter;
    const ms = !search || f.name.toLowerCase().includes(search.toLowerCase()) ||
               f.kontakt.toLowerCase().includes(search.toLowerCase());
    return mf && ms;
  });

  const updStatus = (id, val) => setFirmen(prev => prev.map(f => f.id===id ? {...f,status:val} : f));
  const toggleExp = (id) => setExpanded(p => ({...p,[id]:!p[id]}));

  // ── WEB-SEARCH for real companies ─────────────────────────────────────────
  const autoSearch = useCallback(async () => {
    setSearching(true);
    setSearchLog("🔍 Suche läuft...");
    try {
      const typLabel = FIRMEN_TYPEN.find(t=>t.id===searchTyp)?.label || searchTyp;
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          tools: [{ type:"web_search_20250305", name:"web_search" }],
          system: `Du bist ein B2B-Recherche-Agent für Zinzino/Cellunity Network Marketing in der Schweiz/DACH.
Deine Aufgabe: Echte lokale Firmen finden die als Kooperationspartner für Zinzino-Omega3-Produkte geeignet sind.
Antworte NUR mit JSON, kein Markdown, keine Erklärung davor oder danach.`,
          messages: [{
            role:"user",
            content:`Suche nach echten "${typLabel}" Betrieben in "${searchOrt}" Schweiz die als Kooperationspartner für Zinzino Omega-3 Wellness-Produkte geeignet sind.

Suche konkret nach:
- Name der Firma
- Adresse / Webseite wenn verfügbar  
- Ansprechpartner wenn findbar
- Warum geeignet für Zinzino-Kooperation

Antworte ausschließlich in diesem JSON-Format (kein Text davor/danach):
{
  "firmen": [
    {"name":"Firmenname","kontakt":"Name oder leer","ort":"${searchOrt}","webseite":"url oder leer","warum":"kurze Begründung max 10 Wörter"},
    ...
  ]
}

Finde 5-8 reale, konkrete Firmen. Nur echte Betriebe, keine erfundenen.`
          }]
        })
      });

      const data = await res.json();
      if(data.error) throw new Error(data.error.message);

      // Extract text from all content blocks
      let raw = "";
      (data.content||[]).forEach(block => {
        if(block.type==="text") raw += block.text;
      });

      setSearchLog("📋 Verarbeite Ergebnisse...");

      // Parse JSON from response
      const jsonMatch = raw.match(/\{[\s\S]*"firmen"[\s\S]*\}/);
      if(!jsonMatch) throw new Error("Kein JSON in Antwort gefunden. Antwort: "+raw.slice(0,200));

      const parsed = JSON.parse(jsonMatch[0]);
      const found = parsed.firmen || [];

      if(found.length===0) throw new Error("Keine Firmen gefunden");

      // Add to list (avoid duplicates)
      let added = 0;
      setFirmen(prev => {
        let updated = [...prev];
        found.forEach(f => {
          const exists = updated.some(e => e.name.toLowerCase()===f.name.toLowerCase());
          if(!exists) {
            updated.push({
              id: Date.now()+Math.random(),
              name: f.name,
              typ: searchTyp,
              kontakt: f.kontakt||"",
              ort: f.ort||searchOrt,
              notiz: (f.warum||"")+(f.webseite?" | "+f.webseite:""),
              status:"recherche"
            });
            added++;
          }
        });
        return updated;
      });

      setSearchCount(c=>c+added);
      setSearchLog(`✅ ${added} neue Firmen gefunden und hinzugefügt!`);
    } catch(e) {
      setSearchLog("❌ Fehler: "+e.message);
    }
    setSearching(false);
  }, [searchTyp, searchOrt, firmen]);

  // ── CONTENT GENERATION ────────────────────────────────────────────────────
  const genContent = useCallback(async(firma) => {
    setLoading(p=>({...p,[firma.id]:true}));
    try {
      const typLabel = FIRMEN_TYPEN.find(t=>t.id===firma.typ)?.label || firma.typ;
      const zinzinoAngle = FIRMEN_TYPEN.find(t=>t.id===firma.typ)?.zinzino||"Omega-3 Gesundheitsprodukte";
      const prompts = {
        pitch:`Erstelle eine professionelle Erstansprache (B2B) für Zinzino/Cellunity.
Firma: ${firma.name} | Typ: ${typLabel} | Kontakt: ${firma.kontakt||"unbekannt"} | Ort: ${firma.ort}
Notiz: ${firma.notiz||"keine"}
Zinzino-Relevanz für diese Branche: ${zinzinoAngle}

3 Varianten:
VARIANTE A (Email, formal):
BETREFF: [max 6 Wörter]
TEXT: [max 100 Wörter, professionell, klarer Nutzen für diese Firma]

VARIANTE B (LinkedIn / persönlich):
[max 60 Wörter, direkter]

VARIANTE C (Telefon-Opener):
[30 Wörter, Kaltakquise-Einstieg]

Fokus: Omega-3 für Mitarbeiter/Mitglieder als Wellness-Benefit. Kein MLM-Ton.`,

        kooperation:`Kooperations-Konzept Zinzino/Cellunity × ${firma.name} (${typLabel}, ${firma.ort}):

**Kooperationsidee:** [3 konkrete Punkte]
**Nutzen für ${firma.name}:** [2-3 Vorteile]
**Einstiegsmodell A (Produktplatzierung):** [konkret]
**Einstiegsmodell B (Wellness-Programm):** [konkret]
**Einstiegsangebot:** [kein Risiko für die Firma]
**Nächster Schritt:** [konkreter CTA]`,

        followup:`3 Follow-Up Nachrichten für ${firma.name}, Kontakt: ${firma.kontakt||"unbekannt"}.

FOLLOW-UP 1 (nach 3 Tagen):
[max 40 Wörter, freundlich]

FOLLOW-UP 2 (nach 1 Woche):
[max 50 Wörter, Mehrwert zeigen]

FOLLOW-UP 3 (nach 2 Wochen):
[max 35 Wörter, Tür offenlassen]`,
      };
      const txt = await ai(prompts[aiTyp]);
      setMsgs(p=>({...p,[firma.id]:txt}));
      setExpanded(p=>({...p,[firma.id]:true}));
    } catch(e){
      setMsgs(p=>({...p,[firma.id]:"Fehler: "+e.message}));
    }
    setLoading(p=>({...p,[firma.id]:false}));
  },[aiTyp]);

  const addFirma = () => {
    if(!newFirma.name.trim()) return;
    setFirmen(prev=>[...prev,{...newFirma,id:Date.now(),status:"neu"}]);
    setNewFirma({name:"",typ:"fitness",kontakt:"",ort:"",notiz:""});
    setShowAdd(false);
  };

  return <div>
    {/* ── AUTO-SEARCH BOX ── */}
    <div style={{background:"linear-gradient(135deg,#f0fdf8,#eff6ff)",border:"1.5px solid #d1fae5",borderRadius:12,padding:"14px 16px",marginBottom:14}}>
      <div style={{fontWeight:700,fontSize:13,color:"#111",marginBottom:10}}>
        🔍 Automatische Firmensuche <span style={{fontSize:10,fontWeight:400,color:"#6b7280",marginLeft:6}}>sucht echte lokale Betriebe im Web</span>
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"flex-end"}}>
        <div>
          <div style={{fontSize:10,color:"#6b7280",marginBottom:4}}>Branchen-Typ</div>
          <select value={searchTyp} onChange={e=>setSearchTyp(e.target.value)} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:8,fontSize:12,background:"#fff",color:"#111"}}>
            {FIRMEN_TYPEN.map(t=><option key={t.id} value={t.id}>{t.icon} {t.label}</option>)}
          </select>
        </div>
        <div>
          <div style={{fontSize:10,color:"#6b7280",marginBottom:4}}>Stadt / Region</div>
          <input value={searchOrt} onChange={e=>setSearchOrt(e.target.value)}
            style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:8,fontSize:12,width:120}}
            placeholder="z.B. Bern"/>
        </div>
        <button onClick={autoSearch} disabled={searching||!searchOrt.trim()} style={{padding:"7px 18px",borderRadius:9,fontSize:13,fontWeight:700,background:searching?"#9ca3af":G,color:"#fff",border:"none",cursor:searching?"not-allowed":"pointer",display:"flex",alignItems:"center",gap:6}}>
          {searching?<><Spin/>Suche...</>:"🔍 Jetzt suchen"}
        </button>
      </div>
      {searchLog&&<div style={{marginTop:10,fontSize:12,color:searchLog.startsWith("✅")?"#16a34a":searchLog.startsWith("❌")?"#dc2626":"#6b7280",fontWeight:searchLog.startsWith("✅")||searchLog.startsWith("❌")?700:400}}>
        {searchLog}
      </div>}
      {searchCount>0&&<div style={{marginTop:6,fontSize:11,color:"#6b7280"}}>Total automatisch gefunden: <strong style={{color:G}}>{searchCount} Firmen</strong></div>}
    </div>

    {/* Stats */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:14}}>
      <div style={{background:"#f0fdf8",borderRadius:10,padding:"10px 12px",border:"1px solid #d1fae5"}}>
        <div style={{fontSize:18,fontWeight:800,color:G}}>{firmen.length}</div>
        <div style={{fontSize:10,color:"#6b7280"}}>Firmen total</div>
      </div>
      <div style={{background:"#fffbeb",borderRadius:10,padding:"10px 12px",border:"1px solid #fde68a"}}>
        <div style={{fontSize:18,fontWeight:800,color:"#d97706"}}>{pendingCount}</div>
        <div style={{fontSize:10,color:"#6b7280"}}>In Bearbeitung</div>
      </div>
      <div style={{background:"#f5f3ff",borderRadius:10,padding:"10px 12px",border:"1px solid #ddd6fe"}}>
        <div style={{fontSize:18,fontWeight:800,color:"#7c3aed"}}>{activeCount}</div>
        <div style={{fontSize:10,color:"#6b7280"}}>Aktive Koops</div>
      </div>
    </div>

    {/* Filter + toolbar */}
    <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:10}}>
      <button onClick={()=>setFilter("alle")} style={{padding:"4px 10px",borderRadius:8,fontSize:11,border:"1px solid",borderColor:filter==="alle"?G:"#e5e7eb",background:filter==="alle"?"#f0fdf8":"#fff",color:filter==="alle"?G:"#6b7280",cursor:"pointer",fontWeight:filter==="alle"?700:400}}>Alle ({firmen.length})</button>
      {Object.entries(FIRMEN_STATUS).map(([k,v])=>(
        <button key={k} onClick={()=>setFilter(filter===k?"alle":k)} style={{padding:"4px 10px",borderRadius:8,fontSize:11,border:"1px solid",borderColor:filter===k?v.dot:"#e5e7eb",background:filter===k?v.bg:"#fff",color:filter===k?v.c:"#6b7280",cursor:"pointer",fontWeight:filter===k?700:400}}>{v.label} ({counts[k]||0})</button>
      ))}
    </div>

    <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:12,flexWrap:"wrap"}}>
      <Label>KI generiert:</Label>
      {[{id:"pitch",l:"📧 Erstansprache"},{id:"kooperation",l:"🤝 Kooperation"},{id:"followup",l:"🔄 Follow-Up"}].map(t=>(
        <button key={t.id} onClick={()=>setAiTyp(t.id)} style={{padding:"5px 11px",borderRadius:8,fontSize:11,border:"1.5px solid",borderColor:aiTyp===t.id?G:"#e5e7eb",background:aiTyp===t.id?"#f0fdf8":"#fff",color:aiTyp===t.id?G:"#6b7280",cursor:"pointer",fontWeight:aiTyp===t.id?700:400}}>{t.l}</button>
      ))}
      <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Suchen..." style={{marginLeft:"auto",padding:"5px 10px",border:"1px solid #e5e7eb",borderRadius:8,fontSize:12,width:110}}/>
      <button onClick={()=>setShowAdd(v=>!v)} style={{padding:"5px 12px",borderRadius:8,fontSize:12,fontWeight:700,border:"1.5px solid "+G,background:"#fff",color:G,cursor:"pointer"}}>+ Firma</button>
    </div>

    {/* Manual add form */}
    {showAdd&&<div style={{background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:10,padding:14,marginBottom:12}}>
      <div style={{fontSize:12,fontWeight:700,color:"#111",marginBottom:10}}>Firma manuell hinzufügen</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <input placeholder="Firmenname *" value={newFirma.name} onChange={e=>setNewFirma(p=>({...p,name:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Ansprechpartner" value={newFirma.kontakt} onChange={e=>setNewFirma(p=>({...p,kontakt:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Ort / Stadt" value={newFirma.ort} onChange={e=>setNewFirma(p=>({...p,ort:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <select value={newFirma.typ} onChange={e=>setNewFirma(p=>({...p,typ:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,background:"#fff"}}>
          {FIRMEN_TYPEN.map(t=><option key={t.id} value={t.id}>{t.icon} {t.label}</option>)}
        </select>
      </div>
      <input placeholder="Notizen / Kontext" value={newFirma.notiz} onChange={e=>setNewFirma(p=>({...p,notiz:e.target.value}))} style={{width:"100%",padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,marginBottom:8}}/>
      <div style={{display:"flex",gap:8}}>
        <button onClick={addFirma} style={{padding:"7px 16px",borderRadius:8,fontSize:12,fontWeight:700,background:G,color:"#fff",border:"none",cursor:"pointer"}}>Hinzufügen</button>
        <button onClick={()=>setShowAdd(false)} style={{padding:"7px 12px",borderRadius:8,fontSize:12,border:"1px solid #e5e7eb",background:"#fff",color:"#6b7280",cursor:"pointer"}}>Abbrechen</button>
      </div>
    </div>}

    {/* Firm list */}
    <div style={{border:"1px solid #f3f4f6",borderRadius:12,overflow:"hidden"}}>
      {filtered.length===0&&<div style={{padding:20,textAlign:"center",color:"#9ca3af",fontSize:13}}>Keine Firmen. Starte die automatische Suche oben ↑</div>}
      {filtered.map((f,i)=>{
        const sc      = FIRMEN_STATUS[f.status]||FIRMEN_STATUS.neu;
        const typInfo = FIRMEN_TYPEN.find(t=>t.id===f.typ)||FIRMEN_TYPEN[0];
        const isExp   = expanded[f.id];
        const msg     = msgs[f.id];
        const isLoad  = loading[f.id];
        return (
          <div key={f.id} style={{borderBottom:i<filtered.length-1?"1px solid #f9fafb":"none"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"11px 14px",background:"#fff"}}>
              <div style={{width:36,height:36,borderRadius:9,background:"#f5f3ff",border:"1.5px solid #ddd6fe",display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,flexShrink:0}}>
                {typInfo.icon}
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:700,color:"#111",lineHeight:1.3}}>{f.name}</div>
                <div style={{fontSize:11,color:"#6b7280",lineHeight:1.4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  {f.kontakt&&<span style={{marginRight:8}}>👤 {f.kontakt}</span>}
                  {f.ort&&<span style={{marginRight:8}}>📍 {f.ort}</span>}
                  <span style={{color:"#c4b5fd"}}>{typInfo.label}</span>
                  {typInfo.zinzino&&<span style={{marginLeft:6,color:"#9ca3af",fontSize:10,fontStyle:"italic"}}> · {typInfo.zinzino}</span>}
                </div>
              </div>
              <select value={f.status} onChange={e=>updStatus(f.id,e.target.value)}
                style={{fontSize:11,padding:"3px 6px",border:"1px solid",borderColor:sc.dot,borderRadius:7,background:sc.bg,color:sc.c,cursor:"pointer",flexShrink:0}}>
                {Object.entries(FIRMEN_STATUS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
              </select>
              <button onClick={()=>msg?toggleExp(f.id):genContent(f)}
                style={{padding:"4px 10px",borderRadius:7,fontSize:11,fontWeight:600,border:"1px solid",borderColor:G,background:msg?"#f0fdf8":"#fff",color:G,cursor:"pointer",flexShrink:0,minWidth:60}}>
                {isLoad?<Spin/>:msg?(isExp?"▲":"▼ Text"):"✍️ Gen"}
              </button>
            </div>
            {f.notiz&&<div style={{padding:"0 14px 8px 60px",fontSize:11,color:"#9ca3af",fontStyle:"italic"}}>{f.notiz}</div>}
            {isExp&&msg&&<div style={{padding:"0 14px 14px",background:"#fafafa"}}>
              <div style={{fontSize:12,lineHeight:1.8,color:"#374151",whiteSpace:"pre-wrap",background:"#fff",border:"1px solid #f3f4f6",borderRadius:8,padding:"10px 12px"}}>
                {msg}
              </div>
              <div style={{display:"flex",gap:8,marginTop:8,flexWrap:"wrap"}}>
                <CopyBtn text={msg}/>
                <button onClick={()=>genContent(f)} style={{...s.ghostBtn,fontSize:11}}>↺ Neu</button>
                <button onClick={()=>{updStatus(f.id,"kontakt");}} style={{...s.ghostBtn,fontSize:11,color:"#d97706",borderColor:"#f59e0b"}}>✓ Kontaktiert</button>
                <button onClick={()=>{updStatus(f.id,"termin");}} style={{...s.ghostBtn,fontSize:11,color:"#7c3aed",borderColor:"#a78bfa"}}>📅 Termin</button>
                <button onClick={()=>setFirmen(p=>p.filter(x=>x.id!==f.id))} style={{...s.ghostBtn,fontSize:11,color:"#dc2626",borderColor:"#fca5a5"}}>🗑 Löschen</button>
              </div>
            </div>}
          </div>
        );
      })}
    </div>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 15. COLD OUTREACH EMAIL AGENT
// ══════════════════════════════════════════════════════════════════════════════
function ColdEmailAgent() {
  const [ziel,      setZiel]      = useState("Partner rekrutieren");
  const [branche,   setBranche]   = useState("Gesundheit & Fitness");
  const [kanal,     setKanal]     = useState("Email");
  const [kontext,   setKontext]   = useState("");
  const [loading,   setLoading]   = useState(false);
  const [result,    setResult]    = useState("");
  const [seqLoad,   setSeqLoad]   = useState(false);
  const [sequence,  setSequence]  = useState("");

  const ZIELE = [
    "Partner rekrutieren",
    "Firmenkunden gewinnen",
    "Balance Test anbieten",
    "Kooperation Fitnessstudio",
    "Kooperation Apotheke / Praxis",
    "Kooperation Yoga / Wellness",
  ];
  const BRANCHEN = [
    "Gesundheit & Fitness","Wellness & Beauty","Medizin & Therapie",
    "Sport & Performance","Ernährung & Coaching","Allgemein",
  ];
  const KANAELE = ["Email","LinkedIn","Instagram DM","WhatsApp","Kaltanruf Opener"];

  const genEmails = useCallback(async () => {
    setLoading(true); setResult(""); setSequence("");
    try {
      const txt = await ai(`Du bist ein B2B Cold-Outreach-Experte für Zinzino/Cellunity in der Schweiz/DACH.

AUFTRAG: Erstelle 3 fertige Cold-Outreach-Nachrichten für folgenden Einsatz:
Ziel: ${ziel}
Branche / Zielgruppe: ${branche}
Kanal: ${kanal}
${kontext ? "Zusatz-Kontext: " + kontext : ""}

REGELN:
- Kein MLM-Ton, kein Hype, kein "Pyramid"-Feeling
- Professionell, respektvoll, klar im Nutzen
- Kein Druck, kein falsches Versprechen
- Test-basierter Ansatz (Balance Test als Einstieg wenn sinnvoll)
- Schweizer / DACH Ton

Für jede Variante:

VARIANTE: [Name der Strategie z.B. "Nutzen-First" / "Neugier" / "Social Proof"]
BETREFF: [nur bei Email — max 7 Wörter, öffnungsstarker Betreff]
NACHRICHT:
[fertige Nachricht, ${kanal === "Email" ? "max 120 Wörter, professionelles Email-Format mit Gruss und Abschluss" : "max 70 Wörter, natürlicher Gesprächston"}]
WARUM FUNKTIONIERT DAS: [ein Satz Taktik-Erklärung]
FOLLOW-UP (3-5 Tage später):
[kurze Folgenachricht, max 40 Wörter, wenn keine Antwort]
---

Alle 3 Varianten vollständig ausformuliert. Direkt einsetzbar.`);
      setResult(txt);
    } catch(e) { setResult("Fehler: " + e.message); }
    setLoading(false);
  }, [ziel, branche, kanal, kontext]);

  const genSequence = useCallback(async () => {
    setSeqLoad(true); setSequence("");
    try {
      const txt = await ai(`Erstelle eine 5-Email Cold-Outreach-Sequenz für Zinzino/Cellunity.
Ziel: ${ziel} | Branche: ${branche}
${kontext ? "Kontext: " + kontext : ""}

5 Emails über 3 Wochen verteilt. Jede Email hat einen anderen Winkel.

EMAIL 1 (Tag 1 — Erstkontakt):
BETREFF: [öffnungsstark]
TEXT: [max 100 Wörter — Vorstellung, Nutzen, sanfter CTA]

EMAIL 2 (Tag 4 — Mehrwert):
BETREFF: [anderer Winkel]
TEXT: [max 80 Wörter — wertvolle Info, kein Push]

EMAIL 3 (Tag 8 — Social Proof):
BETREFF: [Ergebnis-orientiert]
TEXT: [max 80 Wörter — konkretes Beispiel oder Datenpunkt, CTA]

EMAIL 4 (Tag 13 — Einwand ausräumen):
BETREFF: [häufigsten Einwand addressieren]
TEXT: [max 70 Wörter — direktes Ansprechen eines Vorbehalts]

EMAIL 5 (Tag 18 — Letzter Versuch):
BETREFF: [ehrlich, Tür offen lassen]
TEXT: [max 60 Wörter — freundlicher Abschluss, kein Druck]

Alle 5 Emails professionell, kein Spam-Ton, DACH-Stil.`);
      setSequence(txt);
    } catch(e) { setSequence("Fehler: " + e.message); }
    setSeqLoad(false);
  }, [ziel, branche, kontext]);

  // Render variants
  const renderResult = (txt) => {
    const blocks = txt.split("---").filter(b => b.trim());
    if (blocks.length <= 1) return <Output text={txt} loading={false} />;
    return blocks.map((block, i) => {
      const lines = block.trim().split("\n");
      let variant="", betreff="", nachricht="", warum="", followup="", mode=null;
      lines.forEach(l => {
        if(l.startsWith("VARIANTE:"))       { variant  = l.replace("VARIANTE:","").trim(); mode=null; }
        else if(l.startsWith("BETREFF:"))   { betreff  = l.replace("BETREFF:","").trim();  mode=null; }
        else if(l.startsWith("NACHRICHT:")) { mode="msg"; }
        else if(l.startsWith("WARUM FUNKTIONIERT")) { warum = lines[lines.indexOf(l)+1]||""; mode=null; }
        else if(l.startsWith("FOLLOW-UP")) { mode="fu"; }
        else if(mode==="msg" && l.trim()) nachricht += (nachricht?"\n":"")+l;
        else if(mode==="fu"  && l.trim()) followup  += (followup?"\n":"")+l;
      });
      if(!nachricht) return null;
      return (
        <div key={i} style={{ border:"1px solid #e5e7eb", borderRadius:11, marginBottom:10, overflow:"hidden" }}>
          <div style={{ padding:"9px 14px", background: i===0?"#f0fdf8":i===1?"#eff6ff":"#faf5ff", borderBottom:"1px solid #f3f4f6", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ fontSize:12, fontWeight:700, color:"#111" }}>Variante {i+1}: {variant}</span>
            <CopyBtn text={(betreff?"Betreff: "+betreff+"\n\n":"")+nachricht+(followup?"\n\n--- Follow-Up ---\n"+followup:"")} />
          </div>
          <div style={{ padding:"12px 14px", background:"#fff" }}>
            {betreff && <div style={{ fontSize:11, fontWeight:700, color:"#6b7280", marginBottom:6 }}>
              📬 Betreff: <span style={{ color:"#111", fontWeight:600 }}>{betreff}</span>
            </div>}
            <div style={{ fontSize:12, lineHeight:1.8, whiteSpace:"pre-wrap", color:"#111", background:"#f9fafb", borderRadius:8, padding:"10px 12px", marginBottom: followup?8:0 }}>
              {nachricht}
            </div>
            {followup && <div style={{ fontSize:11, color:"#6b7280", background:"#fffbeb", border:"1px solid #fde68a", borderRadius:7, padding:"7px 10px", lineHeight:1.7 }}>
              <span style={{ fontWeight:700 }}>🔄 Follow-Up:</span> {followup}
            </div>}
            {warum && <div style={{ fontSize:10, color:"#9ca3af", marginTop:6, fontStyle:"italic" }}>💡 {warum}</div>}
          </div>
        </div>
      );
    });
  };

  return <div>
    {/* Goal + Channel */}
    <Label>Ziel</Label>
    <Chips options={ZIELE} value={ziel} onChange={setZiel} />
    <Label>Branche / Zielgruppe</Label>
    <Chips options={BRANCHEN} value={branche} onChange={setBranche} />
    <Label>Kanal</Label>
    <Chips options={KANAELE} value={kanal} onChange={setKanal} />

    <Label>Zusatz-Kontext (optional)</Label>
    <TA value={kontext} onChange={setKontext} rows={2}
      placeholder="z.B. Zielgruppe sind selbstständige Personal Trainer in Zürich die bereits andere Supplements empfehlen..." />

    {/* Action buttons */}
    <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginBottom:14 }}>
      <Btn onClick={genEmails} loading={loading} label="3 Outreach-Varianten erstellen" icon="✉️" />
      <button onClick={genSequence} disabled={seqLoad} style={{ ...s.primaryBtn, background:"#7c3aed", borderColor:"#7c3aed", opacity: seqLoad?0.6:1 }}>
        {seqLoad ? <><Spin/>Sequenz...</> : "📧 5-Email-Sequenz generieren"}
      </button>
    </div>

    {/* 3 Variants */}
    {loading && <div style={{ padding:14, color:"#6b7280", fontSize:13 }}><Spin />Erstelle Outreach-Nachrichten...</div>}
    {result && <div style={{ marginBottom:14 }}>
      <div style={s.label}>3 Outreach-Varianten</div>
      {renderResult(result)}
    </div>}

    {/* 5-Email Sequence */}
    {seqLoad && <div style={{ padding:14, color:"#6b7280", fontSize:13 }}><Spin />Erstelle 5-Email-Sequenz...</div>}
    {sequence && <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
        <div style={s.label}>5-Email Cold-Sequenz (3 Wochen)</div>
        <CopyBtn text={sequence} />
      </div>
      <div style={{ background:"#f9fafb", border:"1px solid #f3f4f6", borderRadius:12, padding:"14px 16px", fontSize:12, lineHeight:1.85, whiteSpace:"pre-wrap", color:"#111" }}>
        {sequence}
      </div>
    </div>}
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 16. PIPELINE TRACKER — Visual CRM
// ══════════════════════════════════════════════════════════════════════════════
const PIPE_STAGES = [
  { id:"lead",     label:"Lead",       color:"#6b7280", bg:"#f3f4f6", emoji:"👤" },
  { id:"kontakt",  label:"Kontaktiert",color:"#d97706", bg:"#fffbeb", emoji:"💬" },
  { id:"interesse",label:"Interesse",  color:"#7c3aed", bg:"#f5f3ff", emoji:"🔥" },
  { id:"call",     label:"Call/Demo",  color:"#2563eb", bg:"#eff6ff", emoji:"📞" },
  { id:"partner",  label:"✓ Partner",  color:"#16a34a", bg:"#f0fdf4", emoji:"🤝" },
  { id:"kunde",    label:"✓ Kunde",    color:"#0891b2", bg:"#ecfeff", emoji:"💊" },
];

function PipelineAgent() {
  const [leads, setLeads] = useState(()=>{
    const init=[
    { id:1, name:"Max Müller",     stage:"lead",     typ:"partner", kanal:"TikTok",      notiz:"Kommentierte Omega-3 Video",  datum:"heute" },
    { id:2, name:"Sara Keller",    stage:"kontakt",  typ:"kunde",   kanal:"Instagram",   notiz:"Hat Balance Test angefragt",  datum:"26.04.2026" },
    { id:3, name:"Tom Baumann",    stage:"interesse",typ:"partner", kanal:"Cold Email",  notiz:"Ist PT, sehr interessiert",   datum:"25.04.2026" },
    { id:4, name:"Lisa Gerber",    stage:"call",     typ:"partner", kanal:"Warmliste",   notiz:"Call Mittwoch 14:00",         datum:"24.04.2026" },
    ];
    LIVE.pipeline=init; return init;
  });
  const [showAdd, setShowAdd] = useState(false);
  const [newLead, setNewLead] = useState({name:"",stage:"lead",typ:"partner",kanal:"",notiz:""});
  const [aiMsg,   setAiMsg]   = useState({});
  const [aiLoad,  setAiLoad]  = useState({});
  const [filter,  setFilter]  = useState("alle");
  const [view,    setView]    = useState("board"); // board | list

  const counts = Object.fromEntries(PIPE_STAGES.map(s=>[s.id, leads.filter(l=>l.stage===s.id).length]));
  const convRate = leads.length > 0 ? Math.round((leads.filter(l=>["partner","kunde"].includes(l.stage)).length / leads.length)*100) : 0;

  const moveStage = (id, dir) => {
    setLeads(prev => {
      const updated = prev.map(l => {
      if(l.id !== id) return l;
      const idx = PIPE_STAGES.findIndex(s=>s.id===l.stage);
      const newIdx = Math.max(0, Math.min(PIPE_STAGES.length-1, idx+dir));
        return {...l, stage: PIPE_STAGES[newIdx].id};
      });
      LIVE.pipeline = updated;
      return updated;
    });
  };

  const genNextStep = useCallback(async(lead) => {
    setAiLoad(p=>({...p,[lead.id]:true}));
    try {
      const stage = PIPE_STAGES.find(s=>s.id===lead.stage);
      const txt = await ai(`MLM-Coach für Zinzino/Cellunity. Analysiere diesen Lead und sage mir den exakten nächsten Schritt.

Lead: ${lead.name}
Typ: ${lead.typ === "partner" ? "Potentieller Partner" : "Potentieller Kunde"}
Aktueller Stage: ${stage?.label}
Kanal: ${lead.kanal}
Notiz: ${lead.notiz || "keine"}

Antworte NUR mit:
**Nächster Schritt:** [was genau tun in den nächsten 24h]
**Exakte Nachricht:** [fertig formulierte Nachricht für den Kontakt, max 50 Wörter]
**Ziel dieses Schritts:** [in eine Zeile — was soll danach passieren]`);
      setAiMsg(p=>({...p,[lead.id]:txt}));
    } catch(e) { setAiMsg(p=>({...p,[lead.id]:"Fehler: "+e.message})); }
    setAiLoad(p=>({...p,[lead.id]:false}));
  },[]);

  const addLead = () => {
    if(!newLead.name.trim()) return;
    setLeads(p=>[...p,{...newLead, id:Date.now(), datum:new Date().toLocaleDateString("de-CH")}]);
    setNewLead({name:"",stage:"lead",typ:"partner",kanal:"",notiz:""});
    setShowAdd(false);
  };

  const filtered = filter==="alle" ? leads : leads.filter(l=>l.stage===filter);

  return <div>
    {/* Stats bar */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginBottom:14}}>
      {[
        {l:"Leads total",  v:leads.length,       c:"#374151"},
        {l:"In Pipeline",  v:leads.filter(l=>!["partner","kunde"].includes(l.stage)).length, c:"#d97706"},
        {l:"Conversion",   v:convRate+"%",        c:G},
        {l:"Abgeschlossen",v:leads.filter(l=>["partner","kunde"].includes(l.stage)).length,  c:"#2563eb"},
      ].map((s,i)=>(
        <div key={i} style={{background:"#f9fafb",borderRadius:10,padding:"10px 12px",border:"1px solid #f3f4f6"}}>
          <div style={{fontSize:18,fontWeight:800,color:s.c}}>{s.v}</div>
          <div style={{fontSize:10,color:"#9ca3af",marginTop:2}}>{s.l}</div>
        </div>
      ))}
    </div>

    {/* Toolbar */}
    <div style={{display:"flex",gap:8,marginBottom:12,alignItems:"center",flexWrap:"wrap"}}>
      <div style={{display:"flex",border:"1px solid #e5e7eb",borderRadius:8,overflow:"hidden"}}>
        <button onClick={()=>setView("board")} style={{padding:"5px 12px",fontSize:11,fontWeight:view==="board"?700:400,background:view==="board"?G:"#fff",color:view==="board"?"#fff":"#6b7280",border:"none",cursor:"pointer"}}>📊 Board</button>
        <button onClick={()=>setView("list")}  style={{padding:"5px 12px",fontSize:11,fontWeight:view==="list"?700:400, background:view==="list"?G:"#fff", color:view==="list"?"#fff":"#6b7280",border:"none",cursor:"pointer"}}>📋 Liste</button>
      </div>
      <select value={filter} onChange={e=>setFilter(e.target.value)} style={s.select}>
        <option value="alle">Alle Stages</option>
        {PIPE_STAGES.map(s=><option key={s.id} value={s.id}>{s.emoji} {s.label} ({counts[s.id]||0})</option>)}
      </select>
      <button onClick={()=>setShowAdd(v=>!v)} style={{marginLeft:"auto",padding:"5px 12px",borderRadius:8,fontSize:12,fontWeight:700,border:"1.5px solid "+G,background:"#fff",color:G,cursor:"pointer"}}>+ Lead</button>
    </div>

    {/* Add Lead Form */}
    {showAdd&&<div style={{background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:10,padding:14,marginBottom:12}}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <input placeholder="Name *" value={newLead.name} onChange={e=>setNewLead(p=>({...p,name:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Kanal (TikTok, Email...)" value={newLead.kanal} onChange={e=>setNewLead(p=>({...p,kanal:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <select value={newLead.typ} onChange={e=>setNewLead(p=>({...p,typ:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,background:"#fff"}}>
          <option value="partner">🤝 Partner</option>
          <option value="kunde">💊 Kunde</option>
        </select>
        <select value={newLead.stage} onChange={e=>setNewLead(p=>({...p,stage:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,background:"#fff"}}>
          {PIPE_STAGES.map(s=><option key={s.id} value={s.id}>{s.emoji} {s.label}</option>)}
        </select>
      </div>
      <input placeholder="Notiz" value={newLead.notiz} onChange={e=>setNewLead(p=>({...p,notiz:e.target.value}))} style={{width:"100%",padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,marginBottom:8}}/>
      <div style={{display:"flex",gap:8}}>
        <button onClick={addLead} style={{padding:"6px 14px",borderRadius:8,fontSize:12,fontWeight:700,background:G,color:"#fff",border:"none",cursor:"pointer"}}>Hinzufügen</button>
        <button onClick={()=>setShowAdd(false)} style={{padding:"6px 10px",borderRadius:8,fontSize:12,border:"1px solid #e5e7eb",background:"#fff",color:"#6b7280",cursor:"pointer"}}>Abbrechen</button>
      </div>
    </div>}

    {/* Board View */}
    {view==="board"&&<div style={{overflowX:"auto"}}>
      <div style={{display:"flex",gap:8,minWidth:620,paddingBottom:8}}>
        {PIPE_STAGES.map(stage=>{
          const stageleads = leads.filter(l=>l.stage===stage.id);
          return (
            <div key={stage.id} style={{flex:1,minWidth:90,background:stage.bg,borderRadius:10,padding:"10px 8px",border:"1px solid",borderColor:stage.color+"33"}}>
              <div style={{fontSize:10,fontWeight:700,color:stage.color,marginBottom:8,display:"flex",justifyContent:"space-between"}}>
                <span>{stage.emoji} {stage.label}</span>
                <span style={{background:stage.color,color:"#fff",borderRadius:8,padding:"0 5px",fontSize:9}}>{stageleads.length}</span>
              </div>
              {stageleads.map(l=>(
                <div key={l.id} style={{background:"#fff",borderRadius:7,padding:"7px 8px",marginBottom:6,border:"1px solid #f3f4f6",fontSize:11}}>
                  <div style={{fontWeight:700,color:"#111",marginBottom:2}}>{l.name}</div>
                  <div style={{color:"#9ca3af",fontSize:10,marginBottom:4}}>{l.kanal} · {l.typ==="partner"?"🤝":"💊"}</div>
                  <div style={{display:"flex",gap:3}}>
                    <button onClick={()=>moveStage(l.id,-1)} style={{flex:1,padding:"2px 0",fontSize:9,borderRadius:4,border:"1px solid #e5e7eb",background:"#fff",cursor:"pointer"}}>◀</button>
                    <button onClick={()=>moveStage(l.id,+1)} style={{flex:1,padding:"2px 0",fontSize:9,borderRadius:4,background:G,color:"#fff",border:"none",cursor:"pointer"}}>▶</button>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>}

    {/* List View */}
    {view==="list"&&<div style={{border:"1px solid #f3f4f6",borderRadius:12,overflow:"hidden"}}>
      {filtered.map((lead,i)=>{
        const stage = PIPE_STAGES.find(s=>s.id===lead.stage)||PIPE_STAGES[0];
        const msg = aiMsg[lead.id];
        return (
          <div key={lead.id} style={{borderBottom:i<filtered.length-1?"1px solid #f9fafb":"none",background:"#fff"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px"}}>
              <div style={{width:32,height:32,borderRadius:"50%",background:stage.bg,border:"1px solid "+stage.color+"44",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0}}>{stage.emoji}</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:700,color:"#111"}}>{lead.name} <span style={{fontSize:10,color:"#9ca3af",fontWeight:400}}>· {lead.kanal}</span></div>
                <div style={{fontSize:11,color:"#6b7280",marginTop:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{lead.notiz}</div>
              </div>
              <span style={{fontSize:10,padding:"2px 7px",borderRadius:9,background:stage.bg,color:stage.color,fontWeight:700,flexShrink:0,border:"1px solid "+stage.color+"44"}}>{stage.label}</span>
              <div style={{display:"flex",gap:3,flexShrink:0}}>
                <button onClick={()=>moveStage(lead.id,-1)} style={{padding:"3px 6px",fontSize:11,borderRadius:5,border:"1px solid #e5e7eb",background:"#fff",cursor:"pointer"}}>◀</button>
                <button onClick={()=>moveStage(lead.id,+1)} style={{padding:"3px 6px",fontSize:11,borderRadius:5,background:G,color:"#fff",border:"none",cursor:"pointer"}}>▶</button>
                <button onClick={()=>msg?setAiMsg(p=>({...p,[lead.id]:p[lead.id]?null:p[lead.id]})):genNextStep(lead)}
                  style={{padding:"3px 8px",fontSize:10,borderRadius:5,border:"1px solid "+G,background:msg?"#f0fdf8":"#fff",color:G,cursor:"pointer",fontWeight:600}}>
                  {aiLoad[lead.id]?<Spin/>:"💡 Next"}
                </button>
              </div>
            </div>
            {msg&&<div style={{padding:"0 14px 12px 56px"}}>
              <div style={{fontSize:12,lineHeight:1.75,color:"#374151",background:"#f0fdf8",border:"1px solid #d1fae5",borderRadius:8,padding:"9px 12px",whiteSpace:"pre-wrap"}}
                dangerouslySetInnerHTML={{__html:msg.replace(/\*\*(.*?)\*\*/g,"<strong>$1</strong>").replace(/\n/g,"<br/>")}}/>
              <CopyBtn text={msg}/>
            </div>}
          </div>
        );
      })}
      {filtered.length===0&&<div style={{padding:20,textAlign:"center",color:"#9ca3af",fontSize:13}}>Keine Leads in diesem Stage. Klick "+ Lead" um einen hinzuzufügen.</div>}
    </div>}
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 17. BALANCE TEST AGENT — Zinzino's #1 Conversion Tool
// ══════════════════════════════════════════════════════════════════════════════
function BalanceTestAgent() {
  const [phase, setPhase] = useState("erklaeren");
  const [wert,  setWert]  = useState("3:1");
  const [profil,setProfil]= useState("Gesundheitsbewusste Person");
  const [loading,setLoading]=useState(false);
  const [out,   setOut]   = useState("");

  const PHASES = [
    { id:"erklaeren", icon:"🧪", label:"Test erklären",   sub:"Warum der Test?" },
    { id:"einladen",  icon:"📩", label:"Zum Test einladen",sub:"Einladungs-Nachricht" },
    { id:"ergebnis",  icon:"📊", label:"Ergebnis präsentieren", sub:"Mit Zahlen überzeugen" },
    { id:"abschluss", icon:"🎯", label:"Abschluss nach Test", sub:"Kunden/Partner gewinnen" },
    { id:"retest",    icon:"🔄", label:"Retest nach 120 Tagen",sub:"Kundenbindung sichern" },
  ];

  const RATIO_INTERPRETATION = {
    "15:1":"sehr ungünstig — EU-Durchschnitt, dringend handlungsbedarf",
    "10:1":"ungünstig — über dem empfohlenen Wert",
    "7:1":"erhöht — typisch westliche Ernährung",
    "5:1":"leicht erhöht — Verbesserungspotenzial",
    "3:1":"gut — Zinzino Zielbereich",
    "2:1":"optimal — bestmögliches Ergebnis",
  };

  const gen = useCallback(async()=>{
    setLoading(true); setOut("");
    try {
      const prompts = {
        erklaeren:`Erkläre den Zinzino Balance Test so überzeugend und ehrlich, dass jemand ihn unbedingt machen will.
Zielprofil: ${profil}

Erstelle:
**Was ist der Balance Test?**
[2-3 Sätze einfache Erklärung, kein Fachjargon]

**Warum ist das Omega-6:3-Verhältnis so wichtig?**
[3 Punkte mit konkreten Alltagsauswirkungen — müde, Entzündungen, Konzentration]

**Wie funktioniert der Test?**
[Schritt für Schritt: bestellen → Blutprobe → Online-Ergebnis → 120 Tage Protokoll]

**Was kostet ihn jemanden wirklich, wenn er den Test NICHT macht?**
[Emotionale Konsequenz, kein Hype]

**Fertige Erklärung für ein Gespräch:**
[60 Sekunden gesprochener Text, natürlicher Ton, für ${profil}]`,

        einladen:`Erstelle Einladungs-Nachrichten für den Zinzino Balance Test.
Zielprofil: ${profil}

3 Varianten:
VARIANTE 1 (direkt):
[fertige Nachricht, max 50 Wörter, konkreter Nutzen]

VARIANTE 2 (Neugier):
[fertige Nachricht, max 50 Wörter, stellt eine Frage]

VARIANTE 3 (Social Proof):
[fertige Nachricht mit konkretem Ergebnis-Beispiel, max 60 Wörter]

FOLLOW-UP (nach 3 Tagen):
[kurze Erinnerung, max 30 Wörter]

Kein Druck. Der Test kostet wenig und ist non-invasiv.`,

        ergebnis:`Ich muss jemandem ein Balance Test Ergebnis präsentieren.
Aktueller Wert: Omega-6:Omega-3 = ${wert}
Interpretation: ${RATIO_INTERPRETATION[wert]||"zu interpretieren"}
Zielprofil: ${profil}

Erstelle:
**Wie präsentiere ich das Ergebnis ohne Angst zu machen?**
[klare, sachliche Erklärung des Wertes]

**Was bedeutet das konkret für diese Person?**
[2-3 Alltagsbezüge — Energie, Schlaf, Entzündung etc.]

**Der natürliche Weg zum Produkt:**
[wie leite ich von Ergebnis zu BalanceOil+ über — ohne Druck, mit Logik]

**Fertig formulierte Übergangssatz:**
[ein Satz der den Test-Befund mit dem Produktangebot verbindet]

**Wahrscheinliche Reaktion und Antwort:**
[was fragt die Person jetzt — und wie antworte ich?]`,

        abschluss:`Der Balance Test ist gemacht. Jetzt will ich den Kontakt zu Kunde oder Partner konvertieren.
Situation: Wert war ${wert} (${RATIO_INTERPRETATION[wert]||""}), Profil: ${profil}

Erstelle den kompletten Abschluss-Gesprächsleitfaden:
**Übergang (nach Ergebnis):** [was sage ich als erstes]
**Bei Interesse als Kunde:**
[Komplettes Abschluss-Script, max 5 Sätze, natürlich]
**Bei Interesse als Partner:**
[Wie gehe ich vom "Wow, das Produkt ist gut" zu "Willst du das selbst aufbauen?"]
**Wenn jemand sagt "ich muss das überlegen":**
[konkrete Antwort + Follow-Up-Plan]
**Fertige WhatsApp-Nachricht nach dem Gespräch:**
[Zusammenfassung + nächster Schritt, max 60 Wörter]`,

        retest:`120 Tage sind um. Ich will den Retest einleiten und den Kunden langfristig binden.
Kundenprofil: ${profil}

Erstelle:
**Ankündigungs-Nachricht (2 Wochen vor Retest):**
[fertig formuliert, Spannung aufbauen, max 50 Wörter]

**Retest-Einladungs-Nachricht:**
[fertig formuliert, emotionaler Vorfreude-Aufbau, max 60 Wörter]

**Ergebnis-Vergleich präsentieren:**
[Script: wie zeige ich Alt vs. Neu — auch wenn Verbesserung gering]

**Wenn das Ergebnis sich verbessert hat:**
[Reaktion + wie nutze ich das als Testimonial / Social Proof?]

**Wenn keine Verbesserung:**
[ehrlicher Umgang + wie rette ich die Kundenbeziehung?]

**Upgrade / Partner-Gespräch nach Retest:**
[natürlicher Übergang zu "Willst du andere auch so begleiten?"]`,
      };

      setOut(await ai(prompts[phase]));
    } catch(e) { setOut("Fehler: "+e.message); }
    setLoading(false);
  },[phase,wert,profil]);

  return <div>
    {/* Balance Test explanation banner */}
    <div style={{background:"linear-gradient(135deg,#0891b2,#0e7490)",borderRadius:10,padding:"12px 14px",marginBottom:14}}>
      <div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:4}}>🧪 Balance Test = Zinzinos #1 Conversion Tool</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,0.85)",lineHeight:1.6}}>
        Misst das Omega-6:Omega-3-Verhältnis im Blut. EU-Durchschnitt: 15:1. Zinzino-Ziel: 3:1.
        Der Test macht das Gesundheitsproblem messbar — und das Produkt zur logischen Lösung.
      </div>
    </div>

    <Label>Phase im Balance-Test-Prozess</Label>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:14}}>
      {PHASES.map(p=>(
        <button key={p.id} onClick={()=>setPhase(p.id)} style={{padding:"9px 10px",borderRadius:9,cursor:"pointer",border:"1.5px solid",textAlign:"left",borderColor:phase===p.id?G:"#f3f4f6",background:phase===p.id?"#f0fdf8":"#fafafa"}}>
          <div style={{fontSize:14,marginBottom:2}}>{p.icon}</div>
          <div style={{fontSize:11,fontWeight:700,color:phase===p.id?G:"#374151"}}>{p.label}</div>
          <div style={{fontSize:10,color:"#9ca3af"}}>{p.sub}</div>
        </button>
      ))}
    </div>

    {(phase==="ergebnis"||phase==="abschluss")&&<div style={{marginBottom:12}}>
      <Label>Aktueller Test-Wert (Omega-6:3)</Label>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:6}}>
        {Object.keys(RATIO_INTERPRETATION).map(v=>(
          <button key={v} onClick={()=>setWert(v)} style={{padding:"4px 10px",borderRadius:7,fontSize:12,border:"1.5px solid",borderColor:wert===v?"#0891b2":"#e5e7eb",background:wert===v?"#ecfeff":"#fff",color:wert===v?"#0891b2":"#6b7280",cursor:"pointer",fontWeight:wert===v?700:400}}>{v}</button>
        ))}
      </div>
      <div style={{fontSize:11,color:"#6b7280",fontStyle:"italic"}}>{RATIO_INTERPRETATION[wert]}</div>
    </div>}

    <Label>Zielprofil</Label>
    <Chips options={["Gesundheitsbewusste Person","Sportler / Athlet","Erschöpfte Mutter","Büroarbeiter / Stress","Ältere Person","Personal Trainer"]} value={profil} onChange={setProfil}/>

    <Btn onClick={gen} loading={loading} label="Balance Test Script generieren" icon="🧪"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 18. DUPLIKATIONS-AGENT — MLM Growth Engine
// ══════════════════════════════════════════════════════════════════════════════
function DuplikationAgent() {
  const [thema,   setThema]   = useState("Neuen Partner onboarden");
  const [partner, setPartner] = useState("");
  const [loading, setLoading] = useState(false);
  const [out,     setOut]     = useState("");

  const THEMEN = [
    { id:"onboard", label:"Neuen Partner onboarden",        icon:"🎓" },
    { id:"firstweek",label:"Erste Woche begleiten",         icon:"🗓" },
    { id:"system",  label:"System erklären (copy-paste)",   icon:"📋" },
    { id:"aktivieren",label:"Inaktiven Partner reaktivieren",icon:"🔥" },
    { id:"scale",   label:"Partner skalieren (2→10 Team)",  icon:"📈" },
    { id:"meeting", label:"Team-Meeting strukturieren",      icon:"👥" },
    { id:"mindset", label:"Mindset & Durchhaltevermögen",   icon:"🧠" },
    { id:"90days",  label:"90-Tage-Plan für neuen Partner",  icon:"🎯" },
  ];

  const gen = useCallback(async()=>{
    setLoading(true); setOut("");
    try {
      const prompts = {
        onboard:`Ich bin Zinzino/Cellunity Leader und habe gerade einen neuen Partner gewonnen.${partner?" Partner: "+partner:""} 
Erstelle das komplette Onboarding-Protokoll für die ersten 72 Stunden:

**Sofort nach dem Ja (Tag 0):**
[Was tue ich in den ersten 2 Stunden — exakte Schritte]

**Willkommensnachricht (fertig formuliert):**
[WhatsApp, warm, motivierend, max 80 Wörter]

**Erstes Onboarding-Call (Tag 1) — Struktur 30 Min:**
[Agenda mit Zeitangaben und exakten Fragen]

**Was der Partner in der ersten Woche tun soll:**
[Tagesweise, konkret, erreichbar — kein Overwhelm]

**Meine Aufgabe als Leader in Woche 1:**
[Was ich täglich tue um den Partner zu unterstützen]

**Häufige Fehler in der ersten Woche und wie ich sie vermeide:**
[Top 3 Fehler + Lösung]`,

        firstweek:`Begleite einen neuen Zinzino/Cellunity Partner durch die erste Woche.${partner?" Partner: "+partner:""}
Der Partner hat gerade unterschrieben. Diese Woche entscheidet alles.

**Tages-Checkliste für den neuen Partner (Woche 1):**
Mo: [3 Aufgaben]
Di: [3 Aufgaben]
Mi: [3 Aufgaben]
Do: [3 Aufgaben]
Fr: [3 Aufgaben]
Sa: [2 Aufgaben]
So: [1 Aufgabe — Review]

**Mein tägliches Check-in als Leader (max 10 Min/Tag):**
[Was ich jeden Tag frage + womit ich unterstütze]

**Meilenstein-Belohnung Woche 1:**
[Was feiern wir wenn Woche 1 abgeschlossen ist?]`,

        system:`Erkläre einem neuen Partner unser Copy-Paste-System so, dass er es sofort selbst anwenden kann.
Das System: Faceless Content → GHL Funnel → Balance Test → Partner/Kunde.

**Das System in 5 Minuten erklärt:**
[So einfach wie möglich, Schritt für Schritt]

**Was der Partner täglich tut (3 Nicht-Verhandelbare):**
[Konkret, einfach, reproduzierbar]

**Welche Tools er braucht:**
[Minimal — nur was wirklich nötig ist]

**Das erste Video das er aufnehmen soll:**
[Exaktes Script für sein erstes Faceless-Video, 45 Sekunden]

**Der häufigste Fehler neuer Partner:**
[und wie er ihn vermeidet]

**Wann ist ein Partner bereit, selbst zu duplizieren?**
[klare Kriterien]`,

        aktivieren:`Ich habe einen inaktiven Zinzino/Cellunity Partner.${partner?" Partner: "+partner:""} Er/sie hat 2-4 Wochen nichts gemacht.

**Diagnose: Warum werden Partner inaktiv?**
[Top 5 Ursachen mit Lösungsansatz]

**Reaktivierungs-Gespräch (Script):**
[vollständiges Gesprächs-Script, empathisch, ohne Druck]

**Fertige WhatsApp-Nachricht zur Reaktivierung:**
[max 60 Wörter, keine Vorwürfe, neue Energie]

**3 Quick-Wins die ich dem Partner vorschlage:**
[kleine, sofort erreichbare Erfolge]

**Wann ist es Zeit, loszulassen?**
[klares Kriterium — wann ist Energie besser woanders investiert?]`,

        scale:`Ich will von 2 auf 10 aktive Partner skalieren.
Strategie: Duplikation, nicht Akkumulation.

**Das Duplikations-Prinzip in Zinzino/MLM:**
[Was bedeutet Duplikation konkret? Einfache Erklärung]

**Die 4 Hebel für schnelles Team-Wachstum:**
[Konkrete Massnahmen, priorisiert]

**Wöchentliche Leader-Routine (Zeitaufwand max 5h/Woche):**
[was tue ich für mein Team jede Woche]

**Team-Incentive-Idee:**
[eine motivierende Challenge für mein Team diese Woche]

**In 90 Tagen von 2 auf 10 Partner — der Plan:**
[monatliche Meilensteine mit konkreten Zahlen]`,

        meeting:`Strukturiere ein wöchentliches Team-Meeting für Zinzino/Cellunity.
Dauer: 30-45 Minuten. Format: Zoom/Google Meet. Faceless optional.

**Meeting-Agenda (mit Zeitangaben):**
[Minute für Minute Ablauf]

**Opener (erste 5 Min):**
[was sage ich zum Einstieg — Energie aufbauen]

**Wins der Woche — wie moderiere ich das?**
[Struktur für gemeinsames Feiern]

**Lernblock (10 Min):**
[Thema dieser Woche + wie vermittle ich es kurz]

**Gemeinsame Aktion:**
[Was machen wir alle gemeinsam WÄHREND dem Meeting?]

**Abschluss + Commitment:**
[jeder nennt seinen einen Fokus für die Woche]`,

        mindset:`Ich will einen Zinzino/Cellunity Partner (oder mich selbst) durch einen Motivations-Einbruch führen.

**Die häufigsten Mindset-Killer im MLM:**
[Top 5 mit kurzen Gegenstrategien]

**Das "5-Jahres-Denken" Gespräch:**
[wie ich jemanden aus dem Kurzfrist-Denken heraushole]

**Fertige Motivations-Botschaft für den Partner:**
[persönlich, empathisch, 3-5 Sätze — kein "Du schaffst das!" Klischee]

**Wenn jemand sagt "Das funktioniert nicht":**
[ehrliche Antwort + Perspektivwechsel ohne falsche Versprechen]

**Daily Mindset-Routine (5 Minuten):**
[was mache ich jeden Morgen um fokussiert zu bleiben]`,

        "90days":`Erstelle einen 90-Tage-Aktionsplan für einen neuen Zinzino/Cellunity Partner.${partner?" Partner: "+partner:""}
Ziel: In 90 Tagen die ersten 3-5 Partner + 5-10 Kunden.

**MONAT 1 — FUNDAMENT (Wochen 1-4):**
Woche 1: [Fokus + 3 Hauptziele]
Woche 2: [Fokus + 3 Hauptziele]
Woche 3: [Fokus + 3 Hauptziele]
Woche 4: [Fokus + Meilenstein-Check]

**MONAT 2 — MOMENTUM (Wochen 5-8):**
Woche 5-6: [Fokus]
Woche 7-8: [Fokus + Meilenstein]

**MONAT 3 — SKALIERUNG (Wochen 9-12):**
[Übergang zum eigenständigen Leader]

**Tägliche 3 Nicht-Verhandelbare für diesen Partner:**
[was er jeden Tag ohne Ausnahme tut]

**Wochentliche Check-in Fragen (als Leader):**
[3 Fragen die ich jedem Montag stelle]

**Erfolgskriterien am Tag 90:**
[wie messen wir ob es geklappt hat?]`,
      };

      const sel = THEMEN.find(t=>t.label===thema);
      setOut(await ai(prompts[sel?.id||"onboard"]));
    } catch(e) { setOut("Fehler: "+e.message); }
    setLoading(false);
  },[thema,partner]);

  return <div>
    <div style={{background:"linear-gradient(135deg,#7c3aed,#6d28d9)",borderRadius:10,padding:"12px 14px",marginBottom:14}}>
      <div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:4}}>📈 Duplikation = MLM-Wachstumsmotor</div>
      <div style={{fontSize:11,color:"rgba(255,255,255,0.85)",lineHeight:1.6}}>
        1 aktiver Partner = mehr Wachstum als 10 passive. Dein Job als Leader: System kopierbar machen.
      </div>
    </div>

    <Label>Thema</Label>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:14}}>
      {THEMEN.map(t=>(
        <button key={t.label} onClick={()=>setThema(t.label)} style={{padding:"8px 10px",borderRadius:9,cursor:"pointer",border:"1.5px solid",textAlign:"left",borderColor:thema===t.label?"#7c3aed":"#f3f4f6",background:thema===t.label?"#faf5ff":"#fafafa"}}>
          <span style={{fontSize:14,marginRight:6}}>{t.icon}</span>
          <span style={{fontSize:11,fontWeight:700,color:thema===t.label?"#7c3aed":"#374151"}}>{t.label}</span>
        </button>
      ))}
    </div>

    <Label>Partner-Name (optional)</Label>
    <TA value={partner} onChange={setPartner} placeholder="z.B. Sarah — macht seit 1 Woche nichts mehr..." rows={1}/>
    <Btn onClick={gen} loading={loading} label="Duplikations-Script generieren" icon="📈"/>
    <Output text={out} loading={loading}/>
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// MAIN APP
// ══════════════════════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════════════
// 0. MISSION CONTROL — Tägliches HQ. Alles zusammen. Vollautomatisch.
// ══════════════════════════════════════════════════════════════════════════════
const MASTER_CONTEXT = () => {

  const today = new Date();
  const weekday = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"][today.getDay()];
  const dateStr = today.toLocaleDateString("de-CH",{day:"2-digit",month:"long",year:"numeric"});
  return `YANNICK — ZINZINO/CELLUNITY LEADER OS — ${weekday} ${dateStr}

STATUS: Nullstart. 0 Partner, 0 Kunden. System: 18 Agenten, GHL aktiv, 29 Studios kontaktiert.
PHASE: Woche nach Event 12. Mai 2026. Council: Konversationen zuerst, dann System.
BRAND: Cellunity. Faceless Content. Schweiz/DACH. EN + DE.
PRODUKTE: BalanceOil+ (Omega-3), Balance Test (Bluttest), Zinobiotic+ (Darm).
TARGET: 5 Partner/Monat ab Monat 3. B2B Kosmetik = Hauptkanal.

EVENT STATUS (live aus Event-Agent):
${eventSummary||"Kein Event erfasst — Business Beauty Balance 12. Mai: 13 eingeladen, 0 gekommen"}

PIPELINE STATUS (live):
${pipeSum}

STRATEGIE FÜR EVENTS OHNE TEILNAHME:
Wenn 0 Personen gekommen sind: KEIN "Schön dass du dabei warst". Stattdessen:
1. Video der Session nachsenden (falls vorhanden) oder Zusammenfassung + Key-Takeaways
2. Persönliche Nachricht: "Ich weiss du hattest keine Zeit — hier die 3 wichtigsten Punkte"
3. Nächstes Event ankündigen mit klarem Datum
4. Balance Test als niedrigschwelligen Einstieg anbieten

OFFEN/PRIORITÄT:
1. Event-Follow-Up: Video/Summary an alle 13 Eingeladenen senden die NICHT da waren
2. Balance Test NOCH NICHT bestellt — sofort nachholen
3. Noch kein Content live — täglich 1 Post Pflicht
4. 4 Studios noch nicht kontaktiert: Beauty & Nails Kerzers, apricosmetic, Kosmetik-Studio Gysel, Haar & Kosmetikstudio

TOP KONTAKTE FÜR HEUTE (live aus Firmenkunden-Agent):
${LIVE.topContacts}

INSTAGRAM PROFIL AUFBAU:
- Noch kein konsistentes Grid vorhanden
- Ziel: 3 Posts/Woche Minimum, Tägliche Stories
- Content-Mix: 40% Educate, 25% Problem/Myth Bust, 20% Business, 15% CTA
- Ästhetik: Clean, wissenschaftlich, grün/weiss, Omega-3-Visualisierungen

WOCHENTAG-RHYTHMUS:
Mo: Wochenplan + Analytics + 5 Follow-Up DMs
Di: Content-Batch (3 Reels produzieren) + 5 Telefonate Studios
Mi: GHL-Leads bearbeiten + B2B-Nachrichten
Do: YouTube Short + Email-Follow-Ups
Fr: Instagram Carousel + neue Studio-Akquise
Sa: Lernen + nächste Woche vorbereiten
So: Review + Strategie-Update`;
};

function MissionControl() {
  const [briefing,  setBriefing]  = useState(null);
  const [loading,   setLoading]   = useState(false);
  const [mktLoad,   setMktLoad]   = useState(false);
  const [cbLoad,    setCbLoad]    = useState(false);
  const [cbData,    setCbData]    = useState(null);
  const [mktUpdate, setMktUpdate] = useState("");
  const [section,   setSection]   = useState("all"); // all | tasks | content | strategy

  const gen = async () => {
    setLoading(true); setBriefing(null);
    const today = new Date();
    const weekday = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"][today.getDay()];
    try {
      const txt = await ai(MASTER_CONTEXT()+`

Erstelle ein vollständiges TAGES-BRIEFING. Exakt dieses Format, KEIN Markdown (**bold**), NUR plain text in den Feldern:

===TASKS===
TASK1_NR: 1
TASK1_KAT: GESPRÄCH
TASK1_AUFGABE: [max 12 Wörter — konkrete Action]
TASK1_KONTAKT: [Name + Firma]
TASK1_TEXT: [fertig formulierte Nachricht — kopierfertig, 30-60 Wörter]
TASK1_WARUM: [max 8 Wörter]

TASK2_NR: 2
TASK2_KAT: CONTENT
TASK2_AUFGABE: [max 12 Wörter — z.B. "TikTok Reel Educate — Omega-3 Ratio Schock-Hook"]
TASK2_KONTAKT: 
TASK2_TEXT: [IGNORIEREN — siehe CONTENT BRIEF unten]
TASK2_WARUM: [max 8 Wörter]

TASK3_NR: 3
TASK3_KAT: AKQUISE
TASK3_AUFGABE: [max 12 Wörter]
TASK3_KONTAKT: [Name + Firma]
TASK3_TEXT: [fertige Nachricht]
TASK3_WARUM: [max 8 Wörter]
===END_TASKS===

===CONTENT===
POST1_PLATTFORM: [TikTok Reel ODER Instagram Reel ODER Instagram Carousel ODER YouTube Short]
POST1_FORMAT: [Reel ODER Carousel ODER Story ODER Short]
POST1_PILLAR: [Educate ODER Problem ODER Myth Bust ODER Results ODER CTA ODER Geschäftsaufbau]
POST1_HOOK: [exakter erster Satz, max 8 Wörter, scroll-stoppend]
POST1_TOOL1: [ElevenLabs: Voiceover ja/nein + Stimme: ruhig-neutral-DE oder ruhig-neutral-EN]
POST1_TOOL2: [CapCut: ja + Timeline-Hinweis in 1 Satz]
POST1_TOOL3: [Pexels Suchbegriff für B-Roll in Englisch]
POST1_CANVA: [ja/nein + falls ja: Beschreibung Design in 1 Satz]
POST1_ZEIT: [geschätzte Produktionszeit in Minuten]
POST1_INSTAGRAM_FIT: [wie passt das ins Grid — Farbe, Vibe, Positionshinweis]

POST2_PLATTFORM: [andere Plattform als Post 1]
POST2_FORMAT: 
POST2_PILLAR: [anderen Pillar als Post 1]
POST2_HOOK: 
POST2_TOOL1: 
POST2_TOOL2: 
POST2_TOOL3: 
POST2_CANVA: 
POST2_ZEIT: 
POST2_INSTAGRAM_FIT: 

POST3_PLATTFORM: [wieder andere Plattform]
POST3_FORMAT: 
POST3_PILLAR: 
POST3_HOOK: 
POST3_TOOL1: 
POST3_TOOL2: 
POST3_TOOL3: 
POST3_CANVA: 
POST3_ZEIT: 
POST3_INSTAGRAM_FIT: 
===END_CONTENT===

===STRATEGY===
FOKUS_HEUTE: [ein Satz — worauf fokussiert sich Yannick heute]
WICHTIGSTE_CHANCE: [eine konkrete Chance die diese Woche genutzt werden muss]
WARNUNG: [eine konkrete Gefahr oder Fehler der vermieden werden muss]
INSTAGRAM_TIPP: [ein konkreter Tipp für den Profilaufbau heute]
NAECHSTE_WOCHE: [Fokus der nächsten 7 Tage in einem Satz]
===END_STRATEGY===`);

      // Parse all sections
      const getField = (txt, key) => {
        const m = txt.match(new RegExp(key + ": *(.+?)(?=\\n[A-Z_0-9]+:|===|$)", "s"));
        return m ? m[1].trim().replace(/\*\*(.*?)\*\*/g,"$1") : "";
      };

      // Parse content brief
      const cb = {
        format:   getField(txt,"FORMAT"),
        plat:     getField(txt,"PLATTFORM"),
        pillar:   getField(txt,"PILLAR"),
        dauer:    getField(txt,"DAUER"),
        tool1:    getField(txt,"SCHRITT_1_TOOL"),
        anl1:     getField(txt,"SCHRITT_1_ANLEITUNG"),
        tool2:    getField(txt,"SCHRITT_2_TOOL"),
        anl2:     getField(txt,"SCHRITT_2_ANLEITUNG"),
        clip1:    getField(txt,"PEXELS_CLIP_1"),
        clip2:    getField(txt,"PEXELS_CLIP_2"),
        clip3:    getField(txt,"PEXELS_CLIP_3"),
        clip4:    getField(txt,"PEXELS_CLIP_4"),
        tool3:    getField(txt,"SCHRITT_3_TOOL"),
        anl3:     getField(txt,"SCHRITT_3_ANLEITUNG"),
        ov1:      getField(txt,"TEXT_OVERLAY_1"),
        ov2:      getField(txt,"TEXT_OVERLAY_2"),
        ov3:      getField(txt,"TEXT_OVERLAY_3"),
        ov4:      getField(txt,"TEXT_OVERLAY_4"),
        ovStyle:  getField(txt,"TEXT_OVERLAY_STYLE"),
        voEn:     getField(txt,"VOICEOVER_TEXT"),
        voDe:     getField(txt,"VOICEOVER_TEXT_DE"),
        capEn:    getField(txt,"CAPTION_EN"),
        capDe:    getField(txt,"CAPTION_DE"),
        hashtags: getField(txt,"HASHTAGS"),
        thumb:    getField(txt,"THUMBNAIL_IDEE"),
        zeit:     getField(txt,"GESCHAETZTE_PRODUKTIONSZEIT"),
      };

      const tasks = [1,2,3].map(n => ({
        nr:      getField(txt, `TASK${n}_NR`) || String(n),
        kat:     getField(txt, `TASK${n}_KAT`) || "SYSTEM",
        aufgabe: getField(txt, `TASK${n}_AUFGABE`),
        kontakt: getField(txt, `TASK${n}_KONTAKT`),
        text:    getField(txt, `TASK${n}_TEXT`),
        warum:   getField(txt, `TASK${n}_WARUM`),
        done:    false,
      })).filter(t => t.aufgabe);

      const posts = [1,2,3].map(n => ({
        plat:   getField(txt, `POST${n}_PLATTFORM`),
        format: getField(txt, `POST${n}_FORMAT`),
        pillar: getField(txt, `POST${n}_PILLAR`),
        hook:   getField(txt, `POST${n}_HOOK`),
        tool1:  getField(txt, `POST${n}_TOOL1`),
        tool2:  getField(txt, `POST${n}_TOOL2`),
        tool3:  getField(txt, `POST${n}_TOOL3`),
        canva:  getField(txt, `POST${n}_CANVA`),
        zeit:   getField(txt, `POST${n}_ZEIT`),
        igfit:  getField(txt, `POST${n}_INSTAGRAM_FIT`),
      })).filter(p => p.plat);

      const strategy = {
        fokus:    getField(txt, "FOKUS_HEUTE"),
        chance:   getField(txt, "WICHTIGSTE_CHANCE"),
        warnung:  getField(txt, "WARNUNG"),
        ig:       getField(txt, "INSTAGRAM_TIPP"),
        naechste: getField(txt, "NAECHSTE_WOCHE"),
      };

      setBriefing({ tasks, posts, strategy, contentBrief: cb, raw: txt });
    } catch(e) {
      setBriefing({ tasks:[], posts:[], strategy:{ fokus:"Fehler: "+e.message, chance:"", warnung:"", ig:"", naechste:"" }, contentBrief:{}, raw:"" });
    }
    setLoading(false);
  };

  const genMarket = async () => {
    setMktLoad(true); setMktUpdate("");
    try {
      const txt = await ai(`Du bist Strategie-Advisor für Zinzino/Cellunity Cellunity in DACH (${new Date().toLocaleDateString("de-CH")}).

Analysiere aktuelle Marktlage und gib eine Strategie-Empfehlung:

WELLNESS TRENDS: Was ist gerade im Gesundheitsbereich auf TikTok/Instagram DACH im Trend?
OMEGA3 ZEITGEIST: Welche Gesundheitsthemen rund um Entzündung/Omega-3 sind gerade relevant?
SOCIAL MEDIA: Welche Content-Formate performen aktuell auf TikTok/Instagram besonders gut?
BUSINESS OPPORTUNITY: Welche Zielgruppen suchen gerade aktiv nach einem Nebeneinkommen in CH/DE/AT?
ANPASSUNG FÜR YANNICK: Was soll Yannick in den nächsten 2 Wochen anders machen aufgrund dieser Trends?
CONTENT IDEE DES TAGES: Ein konkreter viraler Post-Idee basierend auf aktuellem Trend.

Plain text, keine Markdown-Formatierung, konkret und actionable.`);
      setMktUpdate(txt);
    } catch(e) { setMktUpdate("Fehler: "+e.message); }
    setMktLoad(false);
  };

  const genBrief = async (contentTask) => {
    setCbLoad(true); setCbData(null);
    const topic = contentTask ? contentTask.aufgabe : "TikTok Reel Educate — Omega-3 Ratio erklären";
    try {
      const txt = await ai(`Erstelle einen vollständigen Faceless Video Production Brief für Zinzino/Cellunity.

Thema/Aufgabe: ${topic}
Plattform: TikTok Reel (primär) + Instagram Reel (gleicher Content)
Format: Faceless Video, 45-55 Sekunden, Voiceover + B-Roll + Text-Overlays
Sprache: Englisch primär, Deutsch sekundär
Zielgruppe: DACH, 25-45 Jahre, gesundheitsbewusst

KEIN Markdown. NUR plain text in allen Feldern.

PLATTFORM: TikTok Reel
PILLAR: [Educate ODER Problem ODER Myth Bust ODER Results]
DAUER: 45-55 Sekunden
ZEIT: [Produktionszeit in Minuten]

SCHRITT1_TOOL: ElevenLabs
SCHRITT1_ACTION: elevenlabs.io öffnen → Stimme Rachel (EN) wählen → Text einfügen → MP3 downloaden
STIMME_EN: Rachel — calm, neutral, educational
STIMME_DE: Antoni — ruhig, professionell
VOICEOVER_EN:
[Voiceover Text Englisch — 75-90 Wörter — kurze Sätze — natürliche Sprache — kein Fachjargon — beginnt mit dem Hook]
VOICEOVER_DE:
[Gleicher Text Deutsch — gleiche Qualität]

SCHRITT2_TOOL: Pexels.com
SCHRITT2_ACTION: pexels.com/videos öffnen → Suchbegriff eingeben → kostenlosen Clip downloaden → in Ordner speichern
CLIP1: [Suchbegriff Englisch] — Sekunde 0-8
CLIP2: [Suchbegriff Englisch] — Sekunde 8-20
CLIP3: [Suchbegriff Englisch] — Sekunde 20-35
CLIP4: [Suchbegriff Englisch] — Sekunde 35-55

SCHRITT3_TOOL: CapCut
SCHRITT3_ACTION: App öffnen → Neues Projekt 9:16 → MP3 importieren → Clips in Reihenfolge einfügen → Auto-Captions aktivieren → Text-Overlays hinzufügen → Export
OVERLAY1: [Text Overlay Sekunde 0 — max 5 Wörter — GROSSBUCHSTABEN — weiss fett]
OVERLAY2: [Text Overlay Sekunde 10 — max 5 Wörter]
OVERLAY3: [Text Overlay Sekunde 22 — max 5 Wörter]
OVERLAY4: [Text Overlay Sekunde 38 — max 5 Wörter]

SCHRITT4_TOOL: Caption schreiben
SCHRITT4_ACTION: Caption in TikTok und Instagram einfügen
CAPTION_EN:
[Caption Englisch — Hook-Satz + 2-3 Sätze Mehrwert + CTA — max 70 Wörter]
CAPTION_DE:
[Caption Deutsch — gleiche Qualität]
HASHTAGS: [#omega3 #balancetest #guthealth #nutritionscience #wellnessjourney #antiinflammatory #zinzino #healthtips]

THUMBNAIL: [Erster Frame — 1 Satz — was sieht man — kein Gesicht]`);

      const g = (key, multi=false) => {
        if(multi){
          const m = txt.match(new RegExp(key+":\s*\n([\s\S]*?)(?=\n[A-Z][A-Z_0-9]+:|$)"));
          return m ? m[1].trim().replace(/\*\*(.*?)\*\*/g,"$1") : "";
        }
        const m = txt.match(new RegExp(key+": *(.+?)(?=\n[A-Z_0-9]+:|$)","s"));
        return m ? m[1].trim().replace(/\*\*(.*?)\*\*/g,"$1") : "";
      };
      setCbData({
        plat:    g("PLATTFORM"), pillar:  g("PILLAR"),
        dauer:   g("DAUER"),     zeit:    g("ZEIT"),
        s1tool:  g("SCHRITT1_TOOL"),  s1action: g("SCHRITT1_ACTION"),
        stimmeEn:g("STIMME_EN"),      stimmeDe: g("STIMME_DE"),
        voEn:    g("VOICEOVER_EN",true), voDe: g("VOICEOVER_DE",true),
        s2tool:  g("SCHRITT2_TOOL"),  s2action: g("SCHRITT2_ACTION"),
        clip1:   g("CLIP1"), clip2: g("CLIP2"), clip3: g("CLIP3"), clip4: g("CLIP4"),
        s3tool:  g("SCHRITT3_TOOL"),  s3action: g("SCHRITT3_ACTION"),
        ov1: g("OVERLAY1"), ov2: g("OVERLAY2"), ov3: g("OVERLAY3"), ov4: g("OVERLAY4"),
        s4tool:  g("SCHRITT4_TOOL"),  s4action: g("SCHRITT4_ACTION"),
        capEn:   g("CAPTION_EN",true), capDe: g("CAPTION_DE",true),
        tags:    g("HASHTAGS"), thumb: g("THUMBNAIL"),
      });
    } catch(e){ setCbData({error:e.message}); }
    setCbLoad(false);
  };

  // Auto-load on mount
  useState(() => { gen(); }, []);

  const KAT = {
    "GESPRÄCH":{ bg:"#fef2f2", c:"#dc2626", icon:"🗣" },
    "CONTENT": { bg:"#eff6ff", c:"#2563eb", icon:"📱" },
    "AKQUISE": { bg:"#faf5ff", c:"#7c3aed", icon:"🎯" },
    "SYSTEM":  { bg:"#f0fdf4", c:"#16a34a", icon:"⚙️" },
  };

  const TOOL_ICONS = { "ElevenLabs":"🎙", "CapCut":"✂️", "Pexels":"🎥", "Canva":"🎨" };
  const [taskDone, setTaskDone] = useState({});

  const today = new Date();
  const weekday = ["So","Mo","Di","Mi","Do","Fr","Sa"][today.getDay()];

  return <div>
    {/* Header */}
    <div style={{background:"linear-gradient(135deg,#0f0f0f,#1a1a2e)",borderRadius:12,padding:"16px 18px",marginBottom:14,color:"#fff"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
        <div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.5)",letterSpacing:"0.1em",textTransform:"uppercase",fontFamily:"monospace",marginBottom:4}}>Mission Control · Auto-Briefing</div>
          <div style={{fontSize:16,fontWeight:700}}>{weekday}, {today.toLocaleDateString("de-CH",{day:"2-digit",month:"long"})}</div>
        </div>
        <button onClick={gen} disabled={loading} style={{padding:"7px 14px",borderRadius:8,fontSize:11,fontWeight:700,background:loading?"#333":"#1D9E75",color:"#fff",border:"none",cursor:loading?"not-allowed":"pointer"}}>
          {loading?<><Spin/>Lade...</>:"↺ Refresh"}
        </button>
      </div>
      {/* Section pills */}
      <div style={{display:"flex",gap:6}}>
        {[{id:"all",l:"Alles"},{id:"tasks",l:"3 Tasks"},{id:"content",l:"Content Plan"},{id:"strategy",l:"Strategie"}].map(p=>(
          <button key={p.id} onClick={()=>setSection(p.id)} style={{padding:"4px 10px",borderRadius:20,fontSize:11,border:"1px solid rgba(255,255,255,0.2)",background:section===p.id?"rgba(255,255,255,0.2)":"transparent",color:"#fff",cursor:"pointer",fontWeight:section===p.id?700:400}}>
            {p.l}
          </button>
        ))}
      </div>
    </div>

    {loading&&<div style={{textAlign:"center",padding:"30px",color:"#6b7280",fontSize:13}}>
      <Spin/>Alle Agenten analysieren — Tages-Briefing wird generiert...
    </div>}

    {briefing&&<div>
      {/* ── DAILY TASKS ── */}
      {(section==="all"||section==="tasks")&&<div style={{marginBottom:16}}>
        <div style={{fontSize:11,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:8}}>✅ 3 Aufgaben heute</div>
        {briefing.tasks.map((t,i)=>{
          const kc = KAT[t.kat]||KAT["SYSTEM"];
          const isDone = taskDone[i];
          return (
            <div key={i} style={{border:"1.5px solid #f3f4f6",borderRadius:10,overflow:"hidden",marginBottom:8,background:"#fff",opacity:isDone?0.6:1}}>
              <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",borderBottom:t.text?"1px solid #f9fafb":"none"}}>
                <div onClick={()=>setTaskDone(d=>({...d,[i]:!d[i]}))}
                  style={{width:22,height:22,borderRadius:"50%",border:"2px solid",borderColor:isDone?G:"#d1d5db",background:isDone?G:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                  {isDone?<span style={{color:"#fff",fontSize:10,fontWeight:700}}>✓</span>:<span style={{fontSize:9,fontWeight:700,color:kc.c}}>{t.nr}</span>}
                </div>
                <div style={{flex:1}}>
                  <div style={{fontSize:12,fontWeight:700,color:isDone?"#9ca3af":"#111",textDecoration:isDone?"line-through":"none"}}>{t.aufgabe}</div>
                  {t.kontakt&&<div style={{fontSize:11,color:kc.c,marginTop:1}}>→ {t.kontakt}</div>}
                </div>
                <span style={{fontSize:10,padding:"2px 8px",borderRadius:8,background:kc.bg,color:kc.c,fontWeight:700,flexShrink:0}}>{kc.icon} {t.kat}</span>
              </div>
              {t.text&&<div style={{padding:"8px 12px",background:"#fafafa",display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                <div style={{fontSize:12,lineHeight:1.7,color:"#374151",fontStyle:"italic",flex:1}}>"{t.text}"</div>
                <CopyBtn text={t.text}/>
              </div>}
              {t.warum&&<div style={{padding:"5px 12px",background:"#fff",fontSize:10,color:"#9ca3af"}}>💡 {t.warum}</div>}
            </div>
          );
        })}
      </div>}

      {/* ── CONTENT PLAN ── */}
      {(section==="all"||section==="content")&&<div style={{marginBottom:16}}>
        <div style={{fontSize:11,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:8}}>📱 Content Plan heute — 3 Posts</div>
        {briefing.posts.map((p,i)=>{
          const colors = [["#f0fdf8","#1D9E75"],["#eff6ff","#2563eb"],["#faf5ff","#7c3aed"]];
          const [bg,ac] = colors[i]||colors[0];
          return (
            <div key={i} style={{background:"#fff",border:`1.5px solid ${ac}33`,borderRadius:12,padding:"12px 14px",marginBottom:8}}>
              {/* Post header */}
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                <span style={{fontSize:18,fontWeight:800,color:ac,fontFamily:"serif"}}>{i+1}</span>
                <div style={{flex:1}}>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    <span style={{fontSize:11,fontWeight:700,background:bg,color:ac,padding:"2px 8px",borderRadius:6}}>{p.plat}</span>
                    <span style={{fontSize:11,background:"#f3f4f6",color:"#374151",padding:"2px 8px",borderRadius:6}}>{p.pillar}</span>
                    {p.zeit&&<span style={{fontSize:11,background:"#f3f4f6",color:"#6b7280",padding:"2px 8px",borderRadius:6}}>⏱ {p.zeit} Min</span>}
                  </div>
                </div>
                <CopyBtn text={p.hook}/>
              </div>
              {/* Hook */}
              <div style={{background:"#f9fafb",borderRadius:8,padding:"8px 10px",marginBottom:8,fontSize:13,fontWeight:600,color:"#111",borderLeft:`3px solid ${ac}`}}>
                🪝 "{p.hook}"
              </div>
              {/* Tool chain */}
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:p.igfit?6:0}}>
                {[
                  {icon:"🎙",label:"ElevenLabs",val:p.tool1},
                  {icon:"✂️",label:"CapCut",    val:p.tool2},
                  {icon:"🎥",label:"Pexels",    val:p.tool3},
                  {icon:"🎨",label:"Canva",     val:p.canva},
                ].filter(t=>t.val&&t.val.toLowerCase()!=="nein"&&t.val!=="").map((tool,ti)=>(
                  <div key={ti} style={{background:"#f9fafb",borderRadius:7,padding:"6px 8px",display:"flex",gap:6,alignItems:"flex-start"}}>
                    <span style={{fontSize:13,flexShrink:0}}>{tool.icon}</span>
                    <div>
                      <div style={{fontSize:10,fontWeight:700,color:"#6b7280",textTransform:"uppercase",letterSpacing:"0.05em"}}>{tool.label}</div>
                      <div style={{fontSize:11,color:"#374151",lineHeight:1.4}}>{tool.val}</div>
                    </div>
                  </div>
                ))}
              </div>
              {p.igfit&&<div style={{fontSize:11,color:"#6b7280",background:"#fafafa",borderRadius:7,padding:"6px 8px",marginTop:6}}>
                📷 Instagram Grid: {p.igfit}
              </div>}
            </div>
          );
        })}
      </div>}

      {/* ── CONTENT PRODUCTION BRIEF — separate call ── */}
      {(section==="all"||section==="content")&&<div style={{marginBottom:16}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
          <div style={{fontSize:11,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.08em"}}>🎬 Production Brief — Copy & Paste</div>
          <button onClick={()=>genBrief(briefing&&briefing.tasks&&briefing.tasks.find(t=>t.kat==="CONTENT"))}
            disabled={cbLoad}
            style={{padding:"6px 14px",borderRadius:8,fontSize:11,fontWeight:700,background:cbLoad?"#9ca3af":G,color:"#fff",border:"none",cursor:cbLoad?"not-allowed":"pointer",display:"flex",alignItems:"center",gap:5}}>
            {cbLoad?<><Spin/>Generiere...</>:"✨ Production Brief generieren"}
          </button>
        </div>

        {!cbData&&!cbLoad&&<div style={{background:"#f9fafb",border:"1.5px dashed #e5e7eb",borderRadius:10,padding:"20px",textAlign:"center",color:"#9ca3af",fontSize:12}}>
          ↑ Klicke "Production Brief generieren" für den kompletten Schritt-für-Schritt Guide
        </div>}

        {cbData&&cbData.error&&<div style={{background:"#fef2f2",borderRadius:10,padding:"12px",color:"#dc2626",fontSize:12}}>Fehler: {cbData.error}</div>}

        {cbData&&!cbData.error&&(()=>{
          const cb = cbData;
          const steps = [
            { n:1, icon:"🎙", tool:cb.s1tool||"ElevenLabs", color:"#7c3aed", action:cb.s1action,
              items:[
                {label:"Stimme EN", val:cb.stimmeEn, copy:cb.stimmeEn},
                {label:"Stimme DE", val:cb.stimmeDe, copy:cb.stimmeDe},
                cb.voEn&&{label:"Voiceover EN", val:cb.voEn, copy:cb.voEn, big:true},
                cb.voDe&&{label:"Voiceover DE", val:cb.voDe, copy:cb.voDe, big:true},
              ].filter(Boolean).filter(x=>x.val)
            },
            { n:2, icon:"🎥", tool:cb.s2tool||"Pexels.com", color:"#0891b2", action:cb.s2action,
              items:[
                cb.clip1&&{label:"Clip 1  [0–8s]",  val:cb.clip1, copy:cb.clip1},
                cb.clip2&&{label:"Clip 2  [8–20s]", val:cb.clip2, copy:cb.clip2},
                cb.clip3&&{label:"Clip 3  [20–35s]",val:cb.clip3, copy:cb.clip3},
                cb.clip4&&{label:"Clip 4  [35–55s]",val:cb.clip4, copy:cb.clip4},
              ].filter(Boolean).filter(x=>x.val)
            },
            { n:3, icon:"✂️", tool:cb.s3tool||"CapCut", color:"#dc2626", action:cb.s3action,
              items:[
                cb.ov1&&{label:"Overlay [0s]",  val:cb.ov1, copy:cb.ov1, dark:true},
                cb.ov2&&{label:"Overlay [10s]", val:cb.ov2, copy:cb.ov2, dark:true},
                cb.ov3&&{label:"Overlay [22s]", val:cb.ov3, copy:cb.ov3, dark:true},
                cb.ov4&&{label:"Overlay [38s]", val:cb.ov4, copy:cb.ov4, dark:true},
              ].filter(Boolean).filter(x=>x.val)
            },
            { n:4, icon:"📝", tool:"Caption", color:"#374151", action:cb.s4action||"In TikTok + Instagram einfügen",
              items:[
                cb.capEn&&{label:"Caption EN", val:cb.capEn, copy:cb.capEn, big:true},
                cb.capDe&&{label:"Caption DE", val:cb.capDe, copy:cb.capDe, big:true},
                cb.tags&&{label:"Hashtags",   val:cb.tags,   copy:cb.tags},
              ].filter(Boolean).filter(x=>x.val)
            },
          ].filter(step=>step.items.length>0);

          return <>
            {/* Info bar */}
            <div style={{background:"#111",borderRadius:10,padding:"10px 14px",marginBottom:8,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
              <span style={{fontSize:18}}>🎭</span>
              <span style={{fontSize:12,fontWeight:700,color:"#fff"}}>{cb.plat||"TikTok Reel"}</span>
              <span style={{fontSize:11,background:"rgba(255,255,255,0.12)",color:"rgba(255,255,255,0.8)",padding:"2px 8px",borderRadius:5}}>{cb.pillar||"Educate"}</span>
              <span style={{fontSize:11,color:"rgba(255,255,255,0.5)"}}>⏱ {cb.zeit||"~45"} Min · {cb.dauer||"45s"} · Faceless</span>
              {cb.thumb&&<div style={{width:"100%",fontSize:10,color:"rgba(255,255,255,0.4)",marginTop:2}}>🖼 {cb.thumb}</div>}
            </div>

            {steps.map((step,si)=>(
              <div key={si} style={{border:"1.5px solid #f3f4f6",borderRadius:10,overflow:"hidden",marginBottom:8,background:"#fff"}}>
                {/* Step header */}
                <div style={{display:"flex",alignItems:"center",gap:10,padding:"9px 14px",background:"#fafafa",borderBottom:"1px solid #f3f4f6"}}>
                  <div style={{width:24,height:24,borderRadius:"50%",background:step.color,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                    <span style={{fontSize:11,fontWeight:800,color:"#fff"}}>{step.n}</span>
                  </div>
                  <span style={{fontSize:14}}>{step.icon}</span>
                  <div style={{flex:1}}>
                    <span style={{fontSize:13,fontWeight:700,color:"#111"}}>{step.tool}</span>
                    <div style={{fontSize:11,color:"#6b7280",lineHeight:1.4,marginTop:1}}>{step.action}</div>
                  </div>
                </div>
                {/* Items */}
                <div style={{padding:"6px 14px"}}>
                  {step.items.map((item,ii)=>(
                    <div key={ii} style={{display:"flex",alignItems:"flex-start",gap:10,padding:"8px 0",borderBottom:ii<step.items.length-1?"1px solid #f9fafb":"none"}}>
                      <span style={{fontSize:11,color:"#9ca3af",width:100,minWidth:100,flexShrink:0,marginTop:item.big?10:3}}>{item.label}</span>
                      <div style={{
                        flex:1,
                        background:item.dark?"#111":item.big?"#f8fafc":"transparent",
                        borderRadius:item.dark||item.big?7:0,
                        padding:item.dark||item.big?"8px 10px":"2px 0",
                        fontSize:item.big?12:13,
                        fontWeight:item.dark?700:item.big?400:600,
                        color:item.dark?"#fff":"#111",
                        fontFamily:item.big?"monospace":"inherit",
                        lineHeight:1.75,
                        whiteSpace:item.big?"pre-wrap":"normal",
                      }}>{item.val}</div>
                      <div style={{flexShrink:0,marginTop:item.big?8:1}}>
                        <CopyBtn text={item.copy||item.val}/>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </>;
        })()}
      </div>}

      {/* ── STRATEGY PULSE ── */}      {/* ── STRATEGY PULSE ── */}
      {(section==="all"||section==="strategy")&&<div style={{marginBottom:14}}>
        <div style={{fontSize:11,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:8}}>🧠 Strategie-Pulse</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
          {[
            {icon:"🎯",label:"Fokus heute",   val:briefing.strategy.fokus,   bg:"#f0fdf8", c:"#15803d"},
            {icon:"🚀",label:"Grösste Chance",val:briefing.strategy.chance,  bg:"#eff6ff", c:"#1d4ed8"},
            {icon:"⚠️",label:"Warnung",       val:briefing.strategy.warnung, bg:"#fef2f2", c:"#dc2626"},
            {icon:"📷",label:"Instagram Tipp",val:briefing.strategy.ig,      bg:"#faf5ff", c:"#7c3aed"},
          ].map((item,i)=>(
            <div key={i} style={{background:item.bg,borderRadius:9,padding:"10px 12px"}}>
              <div style={{fontSize:10,fontWeight:700,color:item.c,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:4}}>{item.icon} {item.label}</div>
              <div style={{fontSize:12,lineHeight:1.6,color:"#111"}}>{item.val}</div>
            </div>
          ))}
        </div>
        {briefing.strategy.naechste&&<div style={{background:"#f9fafb",borderRadius:9,padding:"10px 12px",fontSize:12,color:"#374151"}}>
          <strong style={{color:"#6b7280",fontSize:10,textTransform:"uppercase",letterSpacing:"0.05em",display:"block",marginBottom:4}}>📅 Nächste 7 Tage</strong>
          {briefing.strategy.naechste}
        </div>}

        {/* Market Update */}
        <div style={{marginTop:10,border:"1px solid #e5e7eb",borderRadius:10,overflow:"hidden"}}>
          <div style={{padding:"10px 12px",background:"#fff",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
            <div>
              <div style={{fontSize:11,fontWeight:700,color:"#374151"}}>📡 Markt-Update</div>
              <div style={{fontSize:10,color:"#9ca3af"}}>Aktuelle Trends für Content + Strategie</div>
            </div>
            <button onClick={genMarket} disabled={mktLoad} style={{padding:"5px 12px",borderRadius:8,fontSize:11,fontWeight:700,background:mktLoad?"#9ca3af":G,color:"#fff",border:"none",cursor:mktLoad?"not-allowed":"pointer"}}>
              {mktLoad?<><Spin/>Analysiere...</>:"🔄 Markt analysieren"}
            </button>
          </div>
          {mktUpdate&&<div style={{padding:"12px",background:"#fafafa",fontSize:12,lineHeight:1.8,color:"#374151",whiteSpace:"pre-wrap",borderTop:"1px solid #f3f4f6"}}>
            {mktUpdate}
          </div>}
        </div>
      </div>}
    </div>}
  </div>;
}

// ══════════════════════════════════════════════════════════════════════════════
// 20. EVENT MANAGER — Events tracken, Teilnahme erfassen, Follow-Up generieren
// ══════════════════════════════════════════════════════════════════════════════
const EVENT_STATUS = {
  eingeladen:  { label:"Eingeladen",    bg:"#f3f4f6", c:"#6b7280", dot:"#d1d5db", icon:"📩" },
  gekommen:    { label:"Gekommen ✓",    bg:"#f0fdf4", c:"#16a34a", dot:"#22c55e", icon:"✅" },
  nein:        { label:"Nicht gekommen",bg:"#fef2f2", c:"#dc2626", dot:"#ef4444", icon:"❌" },
  followup:    { label:"Follow-Up sent",bg:"#fffbeb", c:"#d97706", dot:"#f59e0b", icon:"💬" },
  interessiert:{ label:"Interessiert",  bg:"#eff6ff", c:"#2563eb", dot:"#3b82f6", icon:"🔥" },
  partner:     { label:"✓ Partner",     bg:"#faf5ff", c:"#7c3aed", dot:"#a78bfa", icon:"🤝" },
};

function EventAgent() {
  const [events, setEvents] = useState(()=>{
    const initial=[{
      id:1,
      name:"Business Beauty & Balance",
      datum:"12.05.2026",
      zeit:"20:00",
      format:"Zoom Webinar",
      link:"https://us06web.zoom.us/j/7623543692",
      notiz:"Kinda Guzzetta, Jessica Kaesermann-Gross, Corina Kronlachner als Speaker",
      teilnehmer:[
        {id:1,name:"Ariane Kosmetik",kontakt:"Claudia Egger",status:"nein"},
        {id:2,name:"Madame Beauty Institut",kontakt:"",status:"nein"},
        {id:3,name:"Beauty Bern",kontakt:"Pollyana",status:"nein"},
        {id:4,name:"Maison Diwa",kontakt:"Ursula Diwa",status:"nein"},
        {id:5,name:"Kosmetik Bellezza",kontakt:"",status:"nein"},
        {id:6,name:"House of Beauty",kontakt:"",status:"nein"},
        {id:7,name:"Jaclyn Cosmetics",kontakt:"Jaclyn",status:"nein"},
        {id:8,name:"Art of Beauty",kontakt:"Arnela Qaja",status:"nein"},
        {id:9,name:"fine Art COSMETIC",kontakt:"Petra Cavelti",status:"nein"},
        {id:10,name:"twofaces cosmetics",kontakt:"Carole Bähler",status:"nein"},
        {id:11,name:"me time cosmetics",kontakt:"Flavia",status:"nein"},
        {id:12,name:"Beauty Solution",kontakt:"",status:"nein"},
        {id:13,name:"Carmen Roy",kontakt:"Carmen Roy",status:"nein"},
      ]
    }
    ];
    LIVE.events=initial;
    return initial;
  });

  const [selEvent, setSelEvent] = useState(0);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [showAddPerson, setShowAddPerson] = useState(false);
  const [newEvent, setNewEvent] = useState({name:"",datum:"",zeit:"20:00",format:"Zoom Webinar",link:"",notiz:""});
  const [newPerson, setNewPerson] = useState({name:"",kontakt:""});
  const [msgs, setMsgs] = useState({});
  const [loading, setLoading] = useState({});
  const [expanded, setExpanded] = useState({});

  const ev = events[selEvent];

  const updStatus = (evId, personId, status) => {
    setEvents(prev => {
      const updated = prev.map(e => e.id!==evId ? e : {
        ...e,
        teilnehmer: e.teilnehmer.map(t => t.id!==personId ? t : {...t,status})
      });
      LIVE.events = updated;
      return updated;
    });
  };

  const addEvent = () => {
    if(!newEvent.name||!newEvent.datum) return;
    setEvents(prev=>{
      const updated=[...prev,{...newEvent,id:Date.now(),teilnehmer:[]}];
      LIVE.events=updated; return updated;
    });
    setNewEvent({name:"",datum:"",zeit:"20:00",format:"Zoom Webinar",link:"",notiz:""});
    setShowNewEvent(false);
    setSelEvent(events.length);
  };

  const addPerson = () => {
    if(!newPerson.name) return;
    setEvents(prev=>prev.map((e,i)=>i!==selEvent?e:{
      ...e,
      teilnehmer:[...e.teilnehmer,{id:Date.now(),name:newPerson.name,kontakt:newPerson.kontakt,status:"eingeladen"}]
    }));
    setNewPerson({name:"",kontakt:""});
    setShowAddPerson(false);
  };

  const genFollowUp = async (evtName, person, status) => {
    const key = `${evtName}-${person.id}`;
    setLoading(l=>({...l,[key]:true}));
    try {
      const prompts = {
        nein: `Schreibe eine Follow-Up-Nachricht für jemanden der NICHT zum Event gekommen ist.
Event: "${evtName}" — Zinzino/Cellunity Business Beauty & Balance Webinar
Person: ${person.name}${person.kontakt?" ("+person.kontakt+")":""}
Situation: Sie wurde eingeladen, ist aber nicht erschienen.

2 Varianten:
VARIANTE A (neugierig machen):
[Nachricht — zeige was sie verpasst hat — max 60 Wörter — kein Vorwurf — neugierig machend]

VARIANTE B (nächste Möglichkeit):
[Nachricht — kündige nächstes Event/Gespräch an — max 50 Wörter — leicht und freundlich]

Auf Deutsch. Kein Druck. Tür offen lassen.`,

        gekommen: `Schreibe eine Follow-Up-Nachricht für jemanden der beim Event WAR.
Event: "${evtName}" — Zinzino/Cellunity Business Beauty & Balance
Person: ${person.name}${person.kontakt?" ("+person.kontakt+")":""}
Situation: War beim Webinar dabei. Jetzt persönliches Gespräch buchen.

2 Varianten:
VARIANTE A (direkt — Balance Test anbieten):
[Nachricht — fragt was ihr am meisten aufgefallen ist — bietet Balance Test an — max 60 Wörter]

VARIANTE B (Business-Interesse ausloten):
[Nachricht — fragt ob sie sich vorstellen könnten das als Standbein zu nutzen — max 60 Wörter]

Auf Deutsch. Warm, persönlich, kein Verkaufsdruck.`,
      };

      const type = status === "gekommen" ? "gekommen" : "nein";
      const txt = await ai(prompts[type]);
      setMsgs(m=>({...m,[key]:txt}));
      setExpanded(e=>({...e,[key]:true}));
    } catch(e){
      setMsgs(m=>({...m,[key]:"Fehler: "+e.message}));
    }
    setLoading(l=>({...l,[key]:false}));
  };

  if(!ev) return <div style={{padding:20,textAlign:"center",color:"#9ca3af"}}>Noch kein Event — klicke "+ Neues Event"</div>;

  const stats = {
    total:       ev.teilnehmer.length,
    gekommen:    ev.teilnehmer.filter(t=>t.status==="gekommen").length,
    nein:        ev.teilnehmer.filter(t=>t.status==="nein").length,
    followup:    ev.teilnehmer.filter(t=>t.status==="followup").length,
    interessiert:ev.teilnehmer.filter(t=>t.status==="interessiert").length,
    partner:     ev.teilnehmer.filter(t=>t.status==="partner").length,
  };

  return <div>
    {/* Event selector */}
    <div style={{display:"flex",gap:6,marginBottom:12,flexWrap:"wrap",alignItems:"center"}}>
      {events.map((e,i)=>(
        <button key={e.id} onClick={()=>setSelEvent(i)} style={{
          padding:"6px 12px",borderRadius:8,fontSize:12,fontWeight:700,cursor:"pointer",border:"1.5px solid",
          borderColor:selEvent===i?G:"#e5e7eb",background:selEvent===i?"#f0fdf8":"#fff",color:selEvent===i?G:"#374151"
        }}>{e.name} <span style={{fontSize:10,fontWeight:400,color:"#9ca3af"}}>· {e.datum}</span></button>
      ))}
      <button onClick={()=>setShowNewEvent(v=>!v)} style={{padding:"6px 12px",borderRadius:8,fontSize:12,fontWeight:700,border:"1.5px solid "+G,background:"#fff",color:G,cursor:"pointer",marginLeft:"auto"}}>+ Neues Event</button>
    </div>

    {/* New event form */}
    {showNewEvent&&<div style={{background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:10,padding:14,marginBottom:12}}>
      <div style={{fontSize:12,fontWeight:700,color:"#111",marginBottom:10}}>Neues Event erstellen</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <input placeholder="Event-Name *" value={newEvent.name} onChange={e=>setNewEvent(p=>({...p,name:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,gridColumn:"1/-1"}}/>
        <input placeholder="Datum z.B. 15.06.2026 *" value={newEvent.datum} onChange={e=>setNewEvent(p=>({...p,datum:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Uhrzeit z.B. 20:00" value={newEvent.zeit} onChange={e=>setNewEvent(p=>({...p,zeit:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Format (Zoom, Präsenz...)" value={newEvent.format} onChange={e=>setNewEvent(p=>({...p,format:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Link (optional)" value={newEvent.link} onChange={e=>setNewEvent(p=>({...p,link:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Notizen" value={newEvent.notiz} onChange={e=>setNewEvent(p=>({...p,notiz:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12,gridColumn:"1/-1"}}/>
      </div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={addEvent} style={{padding:"7px 16px",borderRadius:8,fontSize:12,fontWeight:700,background:G,color:"#fff",border:"none",cursor:"pointer"}}>Event erstellen</button>
        <button onClick={()=>setShowNewEvent(false)} style={{padding:"7px 12px",borderRadius:8,fontSize:12,border:"1px solid #e5e7eb",background:"#fff",color:"#6b7280",cursor:"pointer"}}>Abbrechen</button>
      </div>
    </div>}

    {/* Event header */}
    <div style={{background:G,borderRadius:10,padding:"12px 16px",marginBottom:12,color:"#fff"}}>
      <div style={{fontSize:15,fontWeight:700,marginBottom:3}}>{ev.name}</div>
      <div style={{fontSize:12,opacity:0.85}}>📅 {ev.datum} · 🕐 {ev.zeit} · {ev.format}</div>
      {ev.notiz&&<div style={{fontSize:11,opacity:0.7,marginTop:3}}>{ev.notiz}</div>}
    </div>

    {/* Stats */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8,marginBottom:12}}>
      {[
        {l:"Eingeladen", v:stats.total,        bg:"#f9fafb", c:"#374151"},
        {l:"Gekommen",   v:stats.gekommen,     bg:"#f0fdf4", c:"#16a34a"},
        {l:"Nicht da",   v:stats.nein,         bg:"#fef2f2", c:"#dc2626"},
        {l:"Follow-Up",  v:stats.followup,     bg:"#fffbeb", c:"#d97706"},
        {l:"Interessiert",v:stats.interessiert,bg:"#eff6ff", c:"#2563eb"},
        {l:"Partner",    v:stats.partner,      bg:"#faf5ff", c:"#7c3aed"},
      ].map((s,i)=>(
        <div key={i} style={{background:s.bg,borderRadius:9,padding:"9px 12px"}}>
          <div style={{fontSize:20,fontWeight:800,color:s.c}}>{s.v}</div>
          <div style={{fontSize:10,color:"#6b7280"}}>{s.l}</div>
        </div>
      ))}
    </div>

    {/* Follow-Up legend */}
    <div style={{background:"#fffbeb",border:"1px solid #fde68a",borderRadius:9,padding:"10px 14px",marginBottom:12,fontSize:12,color:"#92400e",lineHeight:1.7}}>
      <strong>Strategie:</strong> Für alle die nicht gekommen sind → neugierig machen + nächstes Event ankündigen. Für alle die gekommen sind → persönliches Gespräch buchen + Balance Test oder Business-Gespräch anbieten.
    </div>

    {/* Add person */}
    <div style={{display:"flex",gap:8,marginBottom:10,alignItems:"center"}}>
      <div style={{fontSize:11,fontWeight:700,color:"#374151"}}>{ev.teilnehmer.length} Personen im Event</div>
      <button onClick={()=>setShowAddPerson(v=>!v)} style={{marginLeft:"auto",padding:"5px 12px",borderRadius:8,fontSize:11,fontWeight:700,border:"1.5px solid "+G,background:"#fff",color:G,cursor:"pointer"}}>+ Person hinzufügen</button>
    </div>

    {showAddPerson&&<div style={{background:"#f9fafb",border:"1px solid #e5e7eb",borderRadius:10,padding:12,marginBottom:10}}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <input placeholder="Name / Firma *" value={newPerson.name} onChange={e=>setNewPerson(p=>({...p,name:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
        <input placeholder="Ansprechpartner" value={newPerson.kontakt} onChange={e=>setNewPerson(p=>({...p,kontakt:e.target.value}))} style={{padding:"7px 10px",border:"1px solid #e5e7eb",borderRadius:7,fontSize:12}}/>
      </div>
      <div style={{display:"flex",gap:8}}>
        <button onClick={addPerson} style={{padding:"6px 14px",borderRadius:8,fontSize:12,fontWeight:700,background:G,color:"#fff",border:"none",cursor:"pointer"}}>Hinzufügen</button>
        <button onClick={()=>setShowAddPerson(false)} style={{padding:"6px 10px",borderRadius:8,fontSize:12,border:"1px solid #e5e7eb",background:"#fff",color:"#6b7280",cursor:"pointer"}}>Abbrechen</button>
      </div>
    </div>}

    {/* Teilnehmer list */}
    <div style={{border:"1px solid #f3f4f6",borderRadius:12,overflow:"hidden"}}>
      {ev.teilnehmer.map((t,i)=>{
        const sc = EVENT_STATUS[t.status]||EVENT_STATUS.eingeladen;
        const key = `${ev.name}-${t.id}`;
        const msg = msgs[key];
        const isExp = expanded[key];
        const isLoad = loading[key];
        return (
          <div key={t.id} style={{borderBottom:i<ev.teilnehmer.length-1?"1px solid #f9fafb":"none"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",background:"#fff"}}>
              <div style={{width:32,height:32,borderRadius:"50%",background:sc.bg,border:"1.5px solid "+sc.dot,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0}}>
                {sc.icon}
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:700,color:"#111"}}>{t.name}</div>
                {t.kontakt&&<div style={{fontSize:11,color:"#6b7280"}}>{t.kontakt}</div>}
              </div>
              {/* Status selector */}
              <select value={t.status} onChange={e=>updStatus(ev.id,t.id,e.target.value)}
                style={{fontSize:11,padding:"3px 6px",border:"1px solid",borderColor:sc.dot,borderRadius:7,background:sc.bg,color:sc.c,cursor:"pointer",flexShrink:0}}>
                {Object.entries(EVENT_STATUS).map(([k,v])=><option key={k} value={k}>{v.icon} {v.label}</option>)}
              </select>
              {/* Follow-up button — only for gekommen or nein */}
              {(t.status==="gekommen"||t.status==="nein")&&
                <button onClick={()=>msg?setExpanded(e=>({...e,[key]:!isExp})):genFollowUp(ev.name,t,t.status)}
                  style={{padding:"4px 10px",borderRadius:7,fontSize:10,fontWeight:600,border:"1px solid",borderColor:t.status==="gekommen"?G:"#f87171",background:msg?"#f0fdf8":"#fff",color:t.status==="gekommen"?G:"#dc2626",cursor:"pointer",flexShrink:0,minWidth:52}}>
                  {isLoad?<Spin/>:msg?(isExp?"▲":"▼"):"✍️"}
                </button>}
            </div>
            {isExp&&msg&&<div style={{padding:"0 14px 12px",background:"#fafafa"}}>
              <div style={{fontSize:12,lineHeight:1.8,color:"#374151",whiteSpace:"pre-wrap",background:"#fff",border:"1px solid #f3f4f6",borderRadius:8,padding:"10px 12px",marginBottom:8}}>
                {msg}
              </div>
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <CopyBtn text={msg}/>
                <button onClick={()=>genFollowUp(ev.name,t,t.status)} style={{...s.ghostBtn,fontSize:11}}>↺ Neu</button>
                <button onClick={()=>updStatus(ev.id,t.id,"followup")} style={{...s.ghostBtn,fontSize:11,color:"#d97706",borderColor:"#f59e0b"}}>✓ Gesendet</button>
                {t.status==="gekommen"&&<button onClick={()=>updStatus(ev.id,t.id,"interessiert")} style={{...s.ghostBtn,fontSize:11,color:"#2563eb",borderColor:"#93c5fd"}}>🔥 Interessiert</button>}
              </div>
            </div>}
          </div>
        );
      })}
    </div>
  </div>;
}

const AGENTS = [
  { id:"mission",   icon:"🚀", label:"Mission Control", sub:"Tägliches HQ · Auto",  C:MissionControl      },
  { id:"pipeline",  icon:"🔀", label:"Pipeline",    sub:"Lead-Tracking CRM",      C:PipelineAgent       },
  { id:"events",    icon:"📅", label:"Events",       sub:"Teilnahme + Follow-Up",  C:EventAgent          },
  { id:"balancetest",icon:"🧪",label:"Balance Test", sub:"#1 Conversion Tool",     C:BalanceTestAgent    },
  { id:"duplikation",icon:"📈",label:"Duplikation",  sub:"Team-Wachstum",          C:DuplikationAgent    },
  { id:"todo",     icon:"✅", label:"ToDo",          sub:"3 Aufgaben / Tag",       C:TodoAgent           },
  { id:"content",  icon:"📱", label:"Content",      sub:"Faceless Posts",          C:ContentAgent        },
  { id:"warmliste",icon:"📋", label:"Warmliste",    sub:"32 Kontakte",             C:WarmlisteAgent      },
  { id:"coldemail",icon:"📧", label:"Cold Email",   sub:"Outreach + Sequenz",      C:ColdEmailAgent      },
  { id:"firmen",   icon:"🏢", label:"Firmenkunden", sub:"B2B + Auto-Suche",        C:FirmenkundenAgent   },
  { id:"kpi",      icon:"📊", label:"KPI Analyse",  sub:"Performance",             C:KpiAgent            },
  { id:"recruit",  icon:"🎯", label:"Recruiting",   sub:"Partner gewinnen",        C:RecruitAgent        },
  { id:"outreach", icon:"💬", label:"Outreach",     sub:"DM Templates",            C:OutreachAgent       },
  { id:"objection",icon:"🛡", label:"Einwände",     sub:"Behandlung",           C:ObjAgent            },
  { id:"call",     icon:"📞", label:"Call Script",  sub:"Gesprächsskript",      C:CallAgent           },
  { id:"onboard",  icon:"🎓", label:"Onboarding",   sub:"Kunden & Partner",     C:OnboardAgent        },
  { id:"income",   icon:"💰", label:"Income Plan",  sub:"Einkommensrechner",    C:IncomeAgent         },
  { id:"email",    icon:"✉️", label:"Email Seq.",   sub:"7-Email-System",       C:EmailAgent          },
  { id:"coach",    icon:"🏆", label:"Team Coach",   sub:"Führung & Mindset",    C:CoachAgent          },
  { id:"strategy", icon:"🧠", label:"Strategie",    sub:"Ganzheitlich",         C:StratAgent          },
];

export default function App() {
  const [active,setActive]=useState("mission");
  const ag=AGENTS.find(a=>a.id===active)||AGENTS[0];
  const ActiveC=ag.C;

  return (
    <div style={{fontFamily:"system-ui,-apple-system,sans-serif",background:"#fff",minHeight:"100vh",maxWidth:720,margin:"0 auto",padding:"16px"}}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}*{box-sizing:border-box}`}</style>

      {/* Header */}
      <div style={{display:"flex",alignItems:"center",gap:12,paddingBottom:14,marginBottom:14,borderBottom:"2px solid "+G}}>
        <div style={{width:40,height:40,borderRadius:10,background:G,display:"flex",alignItems:"center",justifyContent:"center",color:"#fff",fontWeight:800,fontSize:15,flexShrink:0}}>CU</div>
        <div>
          <div style={{fontWeight:700,fontSize:16,color:"#111"}}>Zinzino Leader OS</div>
          <div style={{fontSize:11,color:"#6b7280"}}>Mission Control · 20 Agenten · Vollautomatisch</div>
        </div>
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:5,fontSize:11,color:G,fontWeight:600}}>
          <div style={{width:7,height:7,borderRadius:"50%",background:G}}/>
          {AGENTS.length} aktiv
        </div>
      </div>

      {/* Agent Grid Nav */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:6,marginBottom:18}}>
        {AGENTS.map(a=>(
          <button key={a.id} onClick={()=>setActive(a.id)} style={{
            padding:"8px 6px",borderRadius:10,cursor:"pointer",border:"1.5px solid",textAlign:"left",
            borderColor:active===a.id?G:"#f3f4f6",
            background:active===a.id?"#f0fdf8":"#fafafa",
            transition:"all .15s"
          }}>
            <div style={{fontSize:16,marginBottom:2}}>{a.icon}</div>
            <div style={{fontSize:11,fontWeight:600,color:active===a.id?G:"#374151",lineHeight:1.2}}>{a.label}</div>
            <div style={{fontSize:10,color:"#9ca3af",marginTop:1}}>{a.sub}</div>
          </button>
        ))}
      </div>

      {/* Active Agent */}
      <div style={{background:"#fafafa",borderRadius:14,border:"1px solid #f3f4f6",padding:"16px"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:16,paddingBottom:12,borderBottom:"1px solid #f3f4f6"}}>
          <span style={{fontSize:20}}>{ag.icon}</span>
          <div>
            <div style={{fontWeight:700,fontSize:14,color:"#111"}}>{ag.label}</div>
            <div style={{fontSize:11,color:"#6b7280"}}>{ag.sub}</div>
          </div>
          <span style={{marginLeft:"auto",fontSize:10,background:"#e8f7f2",color:G,padding:"3px 8px",borderRadius:10,fontWeight:600}}>KI-Agent</span>
        </div>
        <ActiveC/>
      </div>

      <div style={{textAlign:"center",marginTop:14,fontSize:11,color:"#d1d5db"}}>
        Cellunity Command Center · Zinzino Leader OS v5.0
      </div>
    </div>
  );
}// ══════════════════════════════════════════════════════════════════════════════
// 1. CONTENT AGENT — 1 COMPLETE FACELESS POST AT A TIME
// ══════════════════════════════════════════════════════════════════════════════
function ContentAgent() {
  const [pillar,  setPillar]  = useState("Educate");
  const [plat,    setPlat]    = useState("TikTok Reel");
  const [lang,    setLang]    = useState("en");
  const [mode,    setMode]    = useState("standard"); // standard | production
  const [loading, setLoading] = useState(false);
  const [post,    setPost]    = useState(null);
  const [history, setHistory] = useState([]);
  const [error,   setError]   = useState("");

  const PLATFORMS = [
    { id:"TikTok Reel",        icon:"🎵", desc:"Fastest growth · 30-60 sec",         top:true },
    { id:"YouTube Short",      icon:"⚡", desc:"60 sec · drives to main video" },
    { id:"Instagram Reel",     icon:"📸", desc:"Discovery + conversion · 30-60 sec" },
    { id:"Instagram Carousel", icon:"🎠", desc:"Most saved · 8 slides · educational" },
    { id:"YouTube Video",      icon:"▶️", desc:"Evergreen SEO · outline format" },
    { id:"Instagram Story",    icon:"⭕", desc:"Trust building · 5-7 slides" },
  ];

  const HEALTH_PILLARS = [
    { id:"Educate",   label:"Educate",   emoji:"💡", cat:"health", tone:"educational, science-based, calm" },
    { id:"Problem",   label:"Problem",   emoji:"⚡", cat:"health", tone:"empathetic, relatable, agitating a real health pain point" },
    { id:"MythBust",  label:"Myth Bust", emoji:"🔥", cat:"health", tone:"bold, contrarian, surprising — bust a common health misconception" },
    { id:"Results",   label:"Results",   emoji:"📈", cat:"health", tone:"specific, proof-based — Balance Test data, no exaggeration" },
    { id:"CTA",       label:"CTA",       emoji:"🎯", cat:"health", tone:"clear, low-pressure, value-forward — invite to take the Balance Test" },
  ];
  const BIZ_PILLARS = [
    { id:"Freiheit",   label:"Freiheit & Zeit",   emoji:"🕊", cat:"biz", tone:"emotional, aspirational — freedom, no boss, flexible hours, family time. Honest: it takes work." },
    { id:"Einkommen",  label:"Zusatzeinkommen",   emoji:"💰", cat:"biz", tone:"practical, grounded — CHF 300-1000 side income is realistic with consistent effort. Real numbers." },
    { id:"Direktvtb",  label:"Direktvertrieb",    emoji:"🏆", cat:"biz", tone:"empowering — direct sales is a real profession. Bust the MLM stigma honestly with facts." },
    { id:"Möglichkeit",label:"Die Möglichkeit",   emoji:"🚀", cat:"biz", tone:"story-driven — 9-5 vs building your own thing. Community, growth, skills, not just money." },
    { id:"TeamAufbau", label:"Team aufbauen",     emoji:"👥", cat:"biz", tone:"leadership-focused — joy of helping others succeed. Duplication: team wins = your wins." },
    { id:"StartHeute", label:"Jetzt starten",     emoji:"⚡", cat:"biz", tone:"urgency without pressure — low barrier, trial mindset, what does first week look like?" },
  ];
  const ALL_PILLARS = [...HEALTH_PILLARS, ...BIZ_PILLARS];
  const PILLARS = ALL_PILLARS;

  const clean = (str) => (str||"")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/^[*-]\s+/gm, "")
    .replace(/^#{2,3}\s*/gm, "")
    .replace(/^#\s+/gm, "")
    .trim();

  const parsePost = (txt) => {
    const g1 = (key) => {
      const m = txt.match(new RegExp("^" + key + ":[ \\t]*(.+?)\\s*$", "m"));
      return m ? clean(m[1]) : "";
    };
    const gN = (key) => {
      const m = txt.match(new RegExp(key + ":\\s*\\n([\\s\\S]*?)(?=\\n[A-Z][A-Z_0-9]{2,}:|\\n---END---|$)"));
      return m ? clean(m[1]) : "";
    };
    return {
      platform:      g1("PLATFORM") || plat,
      hook_en:       g1("HOOK_EN"),        hook_de:       g1("HOOK_DE"),
      hook2_en:      g1("HOOK2_EN"),       hook2_de:      g1("HOOK2_DE"),
      hook3_en:      g1("HOOK3_EN"),       hook3_de:      g1("HOOK3_DE"),
      elevenlabs_en: gN("ELEVENLABS_EN"),  elevenlabs_de: gN("ELEVENLABS_DE"),
      capcut_en:     gN("CAPCUT_EN"),      capcut_de:     gN("CAPCUT_DE"),
      pexels:        gN("PEXELS"),
      audio:         g1("AUDIO"),
      script_en:     gN("SCRIPT_EN"),      script_de:     gN("SCRIPT_DE"),
      overlays_en:   gN("OVERLAYS_EN"),    overlays_de:   gN("OVERLAYS_DE"),
      caption_en:    gN("CAPTION_EN"),     caption_de:    gN("CAPTION_DE"),
      cta_en:        g1("CTA_EN"),         cta_de:        g1("CTA_DE"),
      hashtags_en:   g1("HASHTAGS_EN"),    hashtags_de:   g1("HASHTAGS_DE"),
      visual:        gN("VISUAL"),
      thumbnail:     gN("THUMBNAIL"),
    };
  };

  const buildPrompt = (pl, pt) => {
    const pillarInfo = PILLARS.find(p=>p.id===pt) || PILLARS[0];
    const isBiz = pillarInfo.cat === "biz";
    const isCarousel = pl.includes("Carousel");
    const isStory    = pl.includes("Story");
    const isYT       = pl.includes("YouTube Video");
    const isShort    = pl.includes("Short");

    const BASE = `NO markdown formatting in field values. No bold, no headers. Plain text only.
FACELESS: voiceover or text-on-screen only. No face on camera ever.
Products: BalanceOil+ (Omega-3+polyphenols), Balance Test (blood spot test), Zinobiotic+ (gut).
Brand: calm, science-based, honest. No health claims. DACH audience.
${isBiz ? `BUSINESS CONTENT: angle = ${pillarInfo.tone}
Facts: 10% customer bonus, A-Team (25 customers) = CHF 100/month, flexible side income.
NEVER say "passive income is easy". Be emotionally honest, no get-rich-quick.` : ""}`;

    if (mode === "production") {
      // Production mode: ElevenLabs + CapCut workflow
      const dur = isYT ? "8-10 minutes" : isShort ? "45-55 seconds" : isCarousel ? "N/A (static)" : "45-60 seconds";
      return `${BASE}
You are creating a complete VIDEO PRODUCTION PACKAGE for ${pl} about: ${pillarInfo.label} (tone: ${pillarInfo.tone})

Generate ONE complete production-ready package. Plain text only in all fields.

PLATFORM: ${pl}
HOOK_EN: [best hook, max 8 words, instant scroll-stop — spoken first line]
HOOK2_EN: [alternative hook variant A, different angle, max 8 words]
HOOK3_EN: [alternative hook variant B, max 8 words, question format]
HOOK_DE: [best hook in German]
HOOK2_DE: [variant A in German]
HOOK3_DE: [variant B in German]
ELEVENLABS_EN:
[ElevenLabs-ready voiceover script. ${isCarousel ? "N/A — static images" : `Full ${dur} script.`}
Rules: short sentences max 12 words. Natural pauses marked with [pause]. Emphasis marked with CAPS for key words. No filler words. Reads like a calm knowledgeable friend.
${isYT ? "Include: intro hook (30 sec) / 3 main sections / conclusion with CTA" : "One continuous flow, no section breaks in speech"}]
ELEVENLABS_DE:
[Same script in German, same rules, natural DACH phrasing]
CAPCUT_EN:
[CapCut editing timeline — step by step:
CLIP 1 [0:00-0:03]: description of stock footage + text overlay: "overlay text"
CLIP 2 [0:03-0:08]: description + text overlay
... continue for full video
AUTO-CAPTIONS: yes
TRANSITIONS: cut (no effects — cleaner)
TEXT STYLE: white bold on dark background OR black on white]
PEXELS:
[Exact Pexels.com search terms to find the right stock footage:
Search 1: "search query here" — for which clip
Search 2: "search query here"
Search 3: "search query here"
Search 4: "search query here"]
AUDIO: [Trending audio style for ${pl} in 2026: describe mood, BPM, genre — e.g. "calm lo-fi hip hop 85bpm no lyrics"]
${isCarousel ? `SCRIPT_EN:
[5 slides — SLIDE 1 [Cover]: HEADLINE: text | BODY: 2-3 sentences 25-35 words
SLIDE 2: HEADLINE: | BODY:
SLIDE 3: HEADLINE: | BODY:
SLIDE 4: HEADLINE: | BODY:
SLIDE 5 [CTA]: HEADLINE: | BODY:]
SCRIPT_DE:
[same in German]
OVERLAYS_EN:
[5 slide headlines only, bold, max 6 words each]
OVERLAYS_DE:
[German headlines]` : ""}
CAPTION_EN:
[Caption for ${pl}: hook sentence + 2-3 value lines + soft CTA. Max 80 words. No markdown.]
CAPTION_DE:
[Same in German]
HASHTAGS_EN: [#omega3 #balancetest #guthealth #nutritionscience #wellnessjourney #antiinflammatory #zinzino #healthtips]
HASHTAGS_DE: [#omega3 #darmgesundheit #gesundheit #zinzino #ernaehrung #entzuendung #wohlbefinden #zellgesundheit]
---END---`;
    }

    // Standard mode
    const carouselScript = `5 image slides. Each: HEADLINE: max 6 words | BODY: 2 sentences 25-35 words.
SLIDE 1 [Cover]: HEADLINE: hook | BODY: why this matters
SLIDE 2: HEADLINE: insight | BODY: data or fact
SLIDE 3: HEADLINE: problem | BODY: consequence
SLIDE 4: HEADLINE: solution | BODY: how it works + Balance Test
SLIDE 5 [CTA]: HEADLINE: action | BODY: next step`;

    return `${BASE}
Create ONE complete ${pl} post. Pillar: ${pillarInfo.label} — tone: ${pillarInfo.tone}

PLATFORM: ${pl}
HOOK_EN: [${isYT?"SEO title max 60 chars":"first 2-3 spoken words max 8 words, instant curiosity"}]
HOOK_DE: [same in German]
SCRIPT_EN:
[${isCarousel?carouselScript:isStory?"5 story slides: STORY 1: text / STORY 2: text / etc":isYT?"INTRO: 2 sentences / SECTION 1: title + 3 sentences / SECTION 2: / SECTION 3: / CTA:":"full voiceover 60-80 words, natural spoken pace, [TEXT: overlay] markers every 15 sec"}]
SCRIPT_DE:
[same in German]
OVERLAYS_EN:
[${isCarousel?"5 slide headlines, one per line, max 6 words":isYT?"5 chapter titles with timestamps":"4 on-screen overlays [0:05] text / [0:15] text etc, max 5 words"}]
OVERLAYS_DE:
[same in German]
CAPTION_EN:
[caption 80 words: hook + 3 value sentences + soft CTA]
CAPTION_DE:
[same in German]
CTA_EN: [one clear sentence]
CTA_DE: [same]
HASHTAGS_EN: [#omega3 #balancetest #guthealth #nutritionscience #wellnessjourney #antiinflammatory #zinzino #healthtips]
HASHTAGS_DE: [#omega3 #darmgesundheit #gesundheit #zinzino #ernaehrung #entzuendung #wohlbefinden #zellgesundheit]
VISUAL: [3-4 specific Pexels stock footage ideas, no face]
AUDIO: [music mood 5 words]
---END---`;
  };

  const gen = async () => {
    setLoading(true); setError("");
    try {
      const txt = await ai(buildPrompt(plat, pillar));
      const parsed = parsePost(txt);
      if (!parsed.hook_en && !parsed.caption_en && !parsed.script_en && !parsed.elevenlabs_en) {
        setError("Parsing fehlgeschlagen — nochmals versuchen:\n\n" + txt.slice(0,500));
      } else {
        if (post) setHistory(h => [post, ...h].slice(0, 5));
        setPost(parsed);
      }
    } catch(e) { setError("Fehler: " + e.message); }
    setLoading(false);
  };

  const isEn = lang === "en";
  const pillarInfo = PILLARS.find(p=>p.id===pillar) || PILLARS[0];
  const isBiz = pillarInfo.cat === "biz";

  const F = ({ icon, label, en, de, mono, hi, accent }) => {
    const v = isEn ? en : de;
    if (!v) return null;
    const bg = hi ? "#faf5ff" : accent ? "#f0fdf8" : mono ? "#f8fafc" : "#f9fafb";
    const border = hi ? "#ddd6fe" : accent ? "#d1fae5" : mono ? "#e2e8f0" : "#f3f4f6";
    const labelColor = hi ? "#7c3aed" : accent ? G : "#9ca3af";
    return (
      <div style={{marginBottom:11}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
          <span style={{fontSize:10,fontWeight:700,color:labelColor,textTransform:"uppercase",letterSpacing:"0.06em"}}>{icon} {label}</span>
          <CopyBtn text={v}/>
        </div>
        <div style={{fontSize:12,lineHeight:1.8,whiteSpace:"pre-wrap",color:"#111",
          background:bg, border:`1px solid ${border}`,
          borderRadius:8, padding:"9px 11px", fontFamily: mono ? "monospace" : "inherit"}}>
          {v}
        </div>
      </div>
    );
  };

  const HookVariants = ({ post }) => {
    const hooks = [
      { l:"Hook 1 (Best)", en: post.hook_en,  de: post.hook_de  },
      { l:"Hook 2 (Alt A)",en: post.hook2_en, de: post.hook2_de },
      { l:"Hook 3 (Alt B)",en: post.hook3_en, de: post.hook3_de },
    ].filter(h => h.en || h.de);
    if (hooks.length <= 1) return null;
    return (
      <div style={{marginBottom:12,background:"#fffbeb",border:"1px solid #fde68a",borderRadius:10,padding:"10px 12px"}}>
        <div style={{fontSize:10,fontWeight:700,color:"#d97706",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:8}}>🪝 A/B Hook Variants — Test alle drei</div>
        {hooks.map((h,i) => (
          <div key={i} style={{display:"flex",alignItems:"center",gap:8,marginBottom:i<hooks.length-1?6:0}}>
            <span style={{fontSize:10,color:"#9ca3af",width:70,flexShrink:0}}>{h.l}</span>
            <span style={{fontSize:12,color:"#111",flex:1}}>{isEn ? h.en : h.de}</span>
            <CopyBtn text={isEn ? h.en : h.de}/>
          </div>
        ))}
      </div>
    );
  };

  return <div>
    {/* Faceless banner */}
    <div style={{background:"linear-gradient(135deg,#1D9E75,#0F6E56)",borderRadius:10,padding:"10px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10}}>
      <span style={{fontSize:20}}>🎭</span>
      <div style={{flex:1}}>
        <div style={{fontSize:12,fontWeight:700,color:"#fff"}}>Faceless Content System</div>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.8)"}}>ElevenLabs · CapCut · Pexels · Voiceover · No face needed</div>
      </div>
      {/* Mode toggle */}
      <div style={{display:"flex",border:"1px solid rgba(255,255,255,0.3)",borderRadius:8,overflow:"hidden",flexShrink:0}}>
        <button onClick={()=>setMode("standard")} style={{padding:"5px 10px",fontSize:11,fontWeight:mode==="standard"?700:400,background:mode==="standard"?"rgba(255,255,255,0.25)":"transparent",color:"#fff",border:"none",cursor:"pointer"}}>Standard</button>
        <button onClick={()=>setMode("production")} style={{padding:"5px 10px",fontSize:11,fontWeight:mode==="production"?700:400,background:mode==="production"?"rgba(255,255,255,0.25)":"transparent",color:"#fff",border:"none",cursor:"pointer"}}>🎬 Production</button>
      </div>
    </div>

    {/* Production mode explanation */}
    {mode==="production"&&<div style={{background:"#fffbeb",border:"1px solid #fde68a",borderRadius:9,padding:"10px 14px",marginBottom:14,fontSize:12,color:"#92400e",lineHeight:1.7}}>
      <strong>🎬 Production Mode aktiv:</strong> Du bekommst 3 A/B-Hook-Varianten, ein ElevenLabs-Voiceover-Script (fertig zum Einsprechen lassen), eine CapCut-Timeline, Pexels-Suchbegriffe und Audio-Empfehlung.
    </div>}

    {/* Pillar */}
    <div style={{marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
        <div style={{fontSize:10,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.06em"}}>🌿 Gesundheit</div>
        <div style={{flex:1,height:1,background:"#f3f4f6"}}/>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:5,marginBottom:12}}>
        {HEALTH_PILLARS.map(p=>(
          <button key={p.id} onClick={()=>setPillar(p.id)} style={{
            padding:"7px 6px",borderRadius:9,cursor:"pointer",border:"1.5px solid",textAlign:"center",
            borderColor:pillar===p.id?G:"#f3f4f6", background:pillar===p.id?"#f0fdf8":"#fafafa",
          }}>
            <div style={{fontSize:14,marginBottom:2}}>{p.emoji}</div>
            <div style={{fontSize:10,fontWeight:700,color:pillar===p.id?G:"#374151",lineHeight:1.2}}>{p.label}</div>
          </button>
        ))}
      </div>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:7}}>
        <div style={{fontSize:10,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.06em"}}>🏆 Business & Direktvertrieb</div>
        <div style={{flex:1,height:1,background:"#f3f4f6"}}/>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:5}}>
        {BIZ_PILLARS.map(p=>(
          <button key={p.id} onClick={()=>setPillar(p.id)} style={{
            padding:"8px 8px",borderRadius:9,cursor:"pointer",border:"1.5px solid",textAlign:"left",
            borderColor:pillar===p.id?"#7c3aed":"#f3f4f6", background:pillar===p.id?"#faf5ff":"#fafafa",
          }}>
            <div style={{fontSize:14,marginBottom:2}}>{p.emoji}</div>
            <div style={{fontSize:10,fontWeight:700,color:pillar===p.id?"#7c3aed":"#374151",lineHeight:1.2}}>{p.label}</div>
          </button>
        ))}
      </div>
    </div>

    {/* Platform */}
    <Label>Platform</Label>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:14}}>
      {PLATFORMS.map(p=>(
        <button key={p.id} onClick={()=>setPlat(p.id)} style={{
          padding:"8px 10px",borderRadius:9,cursor:"pointer",border:"1.5px solid",textAlign:"left",
          borderColor:plat===p.id?G:"#f3f4f6", background:plat===p.id?"#f0fdf8":"#fafafa",
        }}>
          <div style={{display:"flex",alignItems:"center",gap:6}}>
            <span style={{fontSize:14}}>{p.icon}</span>
            <div style={{flex:1}}>
              <div style={{fontSize:11,fontWeight:700,color:plat===p.id?G:"#374151"}}>{p.id}</div>
              <div style={{fontSize:10,color:"#9ca3af",lineHeight:1.3}}>{p.desc}</div>
            </div>
            {p.top&&<span style={{fontSize:9,background:"#fef3c7",color:"#d97706",padding:"1px 5px",borderRadius:5,fontWeight:700}}>HOT</span>}
          </div>
        </button>
      ))}
    </div>

    {/* Generate bar */}
    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14,flexWrap:"wrap"}}>
      <button onClick={gen} disabled={loading} style={{
        ...s.primaryBtn,
        background: mode==="production" ? "#7c3aed" : isBiz ? "#7c3aed" : G,
        opacity: loading ? 0.6 : 1
      }}>
        {loading ? <><Spin/>{mode==="production"?"Production Package...":"Generating..."}</> :
          <>{mode==="production"?"🎬":"✨"} {mode==="production"?"Production Package":"Generate"} {pillarInfo.emoji} {pillarInfo.label}</>}
      </button>
      <div style={{display:"flex",border:"1px solid #e5e7eb",borderRadius:8,overflow:"hidden"}}>
        <button onClick={()=>setLang("en")} style={{padding:"6px 12px",fontSize:12,fontWeight:isEn?700:400,background:isEn?G:"#fff",color:isEn?"#fff":"#6b7280",border:"none",cursor:"pointer"}}>🇺🇸 EN</button>
        <button onClick={()=>setLang("de")} style={{padding:"6px 12px",fontSize:12,fontWeight:!isEn?700:400,background:!isEn?G:"#fff",color:!isEn?"#fff":"#6b7280",border:"none",cursor:"pointer"}}>🇩🇪 DE</button>
      </div>
      {post&&<button onClick={gen} disabled={loading} style={{...s.ghostBtn,fontSize:11}}>↺ Variation</button>}
    </div>

    {error&&<div style={{background:"#fef2f2",border:"1px solid #fca5a5",borderRadius:10,padding:"10px 14px",marginBottom:14,fontSize:12,color:"#dc2626",whiteSpace:"pre-wrap"}}>{error}</div>}

    {/* Post output */}
    {post&&<div style={{border:"1px solid #e5e7eb",borderRadius:12,overflow:"hidden",marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:10,padding:"11px 14px",background:"#fff",borderBottom:"1px solid #f3f4f6"}}>
        <div style={{flex:1}}>
          <div style={{fontSize:13,fontWeight:700,color:"#111"}}>{isEn?post.hook_en:post.hook_de}</div>
          <div style={{fontSize:10,color:"#9ca3af",marginTop:1}}>{post.platform} · {pillarInfo.label} · {mode==="production"?"🎬 Production":"Standard"}</div>
        </div>
        <CopyBtn text={[isEn?post.hook_en:post.hook_de, isEn?(post.elevenlabs_en||post.script_en):(post.elevenlabs_de||post.script_de), isEn?post.caption_en:post.caption_de, isEn?post.hashtags_en:post.hashtags_de].filter(Boolean).join("\n\n")}/>
      </div>
      <div style={{padding:14,background:"#fafafa"}}>
        {/* Quick copy */}
        <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:12,padding:"7px 10px",background:"#fff",borderRadius:8,border:"1px solid #f3f4f6"}}>
          <span style={{fontSize:10,color:"#9ca3af",alignSelf:"center"}}>Copy:</span>
          {[
            {l:"🪝 Hook",      v: isEn?post.hook_en:post.hook_de},
            {l:"🎙 ElevenLabs",v: isEn?post.elevenlabs_en:post.elevenlabs_de},
            {l:"🎬 Script",    v: isEn?post.script_en:post.script_de},
            {l:"✂️ CapCut",   v: isEn?post.capcut_en:post.capcut_de},
            {l:"🔍 Pexels",   v: post.pexels},
            {l:"📝 Caption",  v: isEn?post.caption_en:post.caption_de},
            {l:"# Tags",      v: isEn?post.hashtags_en:post.hashtags_de},
          ].filter(x=>x.v).map(x=><CopyBtnLabel key={x.l} label={x.l} text={x.v}/>)}
        </div>

        {/* A/B Hooks — production only */}
        {mode==="production"&&<HookVariants post={post}/>}

        {/* ElevenLabs Script — production */}
        {(post.elevenlabs_en||post.elevenlabs_de)&&<F icon="🎙" label="ElevenLabs Voiceover Script" en={post.elevenlabs_en} de={post.elevenlabs_de} mono accent/>}

        {/* CapCut Timeline — production */}
        {(post.capcut_en||post.capcut_de)&&<F icon="✂️" label="CapCut Timeline" en={post.capcut_en} de={post.capcut_de} mono/>}

        {/* Pexels search terms — production */}
        {post.pexels&&<F icon="🔍" label="Pexels B-Roll Suchbegriffe" en={post.pexels} de={post.pexels}/>}

        {/* Standard script */}
        {!post.elevenlabs_en&&!post.elevenlabs_de&&<F icon="🎬" label={post.platform&&post.platform.includes("Carousel")?"🖼 Slide Texte":"Script / Voiceover"} en={post.script_en} de={post.script_de} mono/>}

        {/* Overlays */}
        {(post.overlays_en||post.overlays_de)&&<F icon="💬" label={post.platform&&post.platform.includes("Carousel")?"Slide Headlines":"Text Overlays"} en={post.overlays_en} de={post.overlays_de} mono/>}

        <F icon="📝" label="Caption" en={post.caption_en} de={post.caption_de}/>
        {(post.cta_en||post.cta_de)&&<F icon="📣" label="CTA" en={post.cta_en} de={post.cta_de}/>}
        {(post.hashtags_en||post.hashtags_de)&&<F icon="#️⃣" label="Hashtags" en={post.hashtags_en} de={post.hashtags_de}/>}

        {post.visual&&!post.capcut_en&&<div style={{marginBottom:11}}>
          <div style={{fontSize:10,fontWeight:700,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:4}}>🎥 {post.platform&&post.platform.includes("Carousel")?"Design Style":"B-Roll"}</div>
          <div style={{fontSize:12,lineHeight:1.75,color:"#374151",background:"#fff8ed",border:"1px solid #fed7aa",borderRadius:8,padding:"9px 11px",whiteSpace:"pre-wrap"}}>{post.visual}</div>
        </div>}
        {post.audio&&<div style={{fontSize:11,color:"#6b7280",padding:"7px 11px",background:"#f0fdf8",borderRadius:8}}>🎵 {post.audio}</div>}
      </div>
    </div>}

    {/* History */}
    {history.length>0&&<div>
      <div style={{fontSize:11,fontWeight:600,color:"#9ca3af",textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:8}}>Frühere Posts</div>
      {history.map((h,i)=>(
        <div key={i} onClick={()=>{setHistory(prev=>[post,...prev.filter((_,j)=>j!==i)].slice(0,5));setPost(h);}}
          style={{padding:"9px 12px",background:"#fafafa",border:"1px solid #f3f4f6",borderRadius:9,marginBottom:6,cursor:"pointer",display:"flex",alignItems:"center",gap:8}}>
          <span style={{fontSize:11,color:"#9ca3af"}}>#{i+1}</span>
          <span style={{fontSize:12,color:"#374151",flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{isEn?h.hook_en:h.hook_de}</span>
          <span style={{fontSize:10,color:"#9ca3af"}}>{h.platform}</span>
        </div>
      ))}
    </div>}
  </div>;
}

