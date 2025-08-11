import { useEffect, useMemo, useState } from "react";
import "./App.css";
import {
  ResponsiveContainer, PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from "recharts";

const COLORS = ["#4F46E5", "#10B981", "#F59E0B"];
const fx = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const todayISO = () => new Date().toISOString().slice(0,10);
const clamp = (v,min,max) => Math.max(min, Math.min(max,v));

export default function App() {
  // profile
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  // plan
  const [income, setIncome] = useState("");
  const [needsPct, setNeedsPct] = useState(50);
  const [wantsPct, setWantsPct] = useState(30);
  const [investPct, setInvestPct] = useState(20);
  // categories
  const [cats, setCats] = useState([
    { id: "rent", label: "Rent", bucket: "needs" },
    { id: "groceries", label: "Groceries", bucket: "needs" },
    { id: "utilities", label: "Utilities", bucket: "needs" },
    { id: "eatingout", label: "Eating Out", bucket: "wants" },
    { id: "entertainment", label: "Entertainment", bucket: "wants" },
    { id: "shopping", label: "Shopping", bucket: "wants" },
    { id: "investments", label: "Investments", bucket: "invest" },
  ]);

  // transactions
  const [tx, setTx] = useState([
    // { id, date, categoryId, amount, note }
  ]);

  // ui
  const [tab, setTab] = useState("plan"); // plan | tx | insights
  const [err, setErr] = useState("");

  // load/save
  useEffect(() => {
    const raw = localStorage.getItem("budgetx_v1");
    if (!raw) return;
    try {
      const s = JSON.parse(raw);
      setName(s.name ?? "");
      setCity(s.city ?? "");
      setIncome(s.income ?? "");
      setNeedsPct(s.needsPct ?? 50);
      setWantsPct(s.wantsPct ?? 30);
      setInvestPct(s.investPct ?? 20);
      setCats(s.cats ?? []);
      setTx(s.tx ?? []);
    } catch {}
  }, []);
  useEffect(() => {
    const s = { name, city, income, needsPct, wantsPct, investPct, cats, tx };
    localStorage.setItem("budgetx_v1", JSON.stringify(s));
  }, [name, city, income, needsPct, wantsPct, investPct, cats, tx]);

  // keep 100%
  function setNeeds(v){
    const n = clamp(+v,0,100);
    const leftover = 100 - n;
    const wshare = wantsPct / (wantsPct + investPct || 1);
    setNeedsPct(n);
    const w = Math.round(leftover * wshare);
    setWantsPct(w);
    setInvestPct(100 - n - w);
  }
  function setWants(v){
    const w = clamp(+v,0,100 - needsPct);
    setWantsPct(w); setInvestPct(100 - needsPct - w);
  }
  function setInvest(v){
    const i = clamp(+v,0,100 - needsPct);
    setInvestPct(i); setWantsPct(100 - needsPct - i);
  }

  const monthly = Math.max(0, +income || 0);
  const caps = {
    needs: (monthly * needsPct)/100,
    wants: (monthly * wantsPct)/100,
    invest: (monthly * investPct)/100,
  };

  // sums by bucket + by category (current month)
  const monthKey = new Date().toISOString().slice(0,7); // YYYY-MM
  const txThisMonth = tx.filter(t => (t.date || "").slice(0,7) === monthKey);

  const sumByCat = useMemo(() => {
    const map = new Map();
    txThisMonth.forEach(t => map.set(t.categoryId, (map.get(t.categoryId)||0) + Math.max(0,+t.amount||0)));
    return map;
  }, [txThisMonth]);

  const sumByBucket = useMemo(() => {
    const sums = { needs:0, wants:0, invest:0 };
    txThisMonth.forEach(t=>{
      const c = cats.find(c => c.id===t.categoryId);
      if(!c) return;
      const b = c.bucket;
      sums[b] += Math.max(0,+t.amount||0);
    });
    return sums;
  }, [txThisMonth, cats]);

  const over = {
    needs: sumByBucket.needs > caps.needs,
    wants: sumByBucket.wants > caps.wants,
    invest: sumByBucket.invest > caps.invest,
  };

  // projections: if you saved "invest" each month, 12-month projection
  const projection = Array.from({length:12}).map((_,i)=>({
    month: mLabel(i),
    saved: caps.invest,
    cum: caps.invest * (i+1),
  }));

  const pieData = [
    { name: `Needs (${needsPct}%)`, value: caps.needs },
    { name: `Wants (${wantsPct}%)`, value: caps.wants },
    { name: `Invest (${investPct}%)`, value: caps.invest },
  ];

  // handlers
  function addCat(){ setCats([...cats, { id: uid(), label: "", bucket: "wants" }]); }
  function updateCat(i, key, val){
    setCats(cats.map((c,idx)=> idx===i ? {...c, [key]: val} : c));
  }
  function removeCat(i){
    const id = cats[i].id;
    setCats(cats.filter((_,idx)=>idx!==i));
    setTx(tx.filter(t => t.categoryId !== id));
  }

  function addTx(){
    setTx([{ id: uid(), date: todayISO(), categoryId: cats[0]?.id || "", amount: "", note:"" }, ...tx]);
  }
  function updateTx(i, key, val){
    setTx(tx.map((t,idx)=> idx===i ? {...t, [key]: val} : t));
  }
  function removeTx(i){ setTx(tx.filter((_,idx)=> idx!==i)); }

  function exportCSV(){
    const headers = ["date","category","bucket","amount","note"];
    const rows = tx.map(t=>{
      const c = cats.find(c=>c.id===t.categoryId);
      return [
        t.date,
        c?.label || "",
        c?.bucket || "",
        (''+t.amount).replaceAll(",",""),
        (t.note||"").replaceAll(",",";"),
      ].join(",");
    });
    download("budgetx-transactions.csv", [headers.join(","), ...rows].join("\n"));
  }

  function validatePlan(){
    setErr("");
    if (monthly<=0) return setErr("Enter a valid monthly income.");
    if (needsPct + wantsPct + investPct !== 100) return setErr("Percentages must total 100%.");
  }

  return (
    <div className="wrap">
      <header className="top">
        <h1>BudgetX</h1>
        <nav className="tabs">
          <button className={tab==="plan"?"active":""} onClick={()=>setTab("plan")}>Plan</button>
          <button className={tab==="tx"?"active":""} onClick={()=>setTab("tx")}>Transactions</button>
          <button className={tab==="insights"?"active":""} onClick={()=>setTab("insights")}>Insights</button>
        </nav>
      </header>

      {tab==="plan" && (
        <section className="grid">
          <div className="card">
            <h2>Your Plan</h2>
            <div className="form">
              <label> Name <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g., Kevin" /></label>
              <label> City <input value={city} onChange={e=>setCity(e.target.value)} placeholder="e.g., London" /></label>
              <label> Monthly Income (GBP) <input type="number" min="0" step="50" value={income} onChange={e=>setIncome(e.target.value)} placeholder="e.g., 2500" /></label>

              <Pct label="Needs" value={needsPct} onChange={setNeeds} />
              <Pct label="Wants" value={wantsPct} onChange={setWants} />
              <Pct label="Invest" value={investPct} onChange={setInvest} />

              <div className="row end">
                {err && <span className="error">{err}</span>}
                <button className="primary" onClick={validatePlan}>Validate Plan</button>
              </div>
            </div>

            <div className="summary">
              <div><span>Needs</span><strong>{fx.format(caps.needs)}</strong></div>
              <div><span>Wants</span><strong>{fx.format(caps.wants)}</strong></div>
              <div><span>Invest</span><strong>{fx.format(caps.invest)}</strong></div>
            </div>

            <div className="chart">
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={60} outerRadius={100} paddingAngle={2}>
                    {pieData.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                  </Pie>
                  <Tooltip formatter={(v)=>fx.format(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card">
            <h2>Categories</h2>
            <div className="small muted">Drag sliders in Plan to change caps. Each category belongs to Needs/Wants/Invest.</div>
            <div className="catGrid">
              {cats.map((c, i)=>(
                <div className="catRow" key={c.id}>
                  <input className="catName" placeholder="Label" value={c.label} onChange={e=>updateCat(i,"label",e.target.value)} />
                  <select className="catBucket" value={c.bucket} onChange={e=>updateCat(i,"bucket",e.target.value)}>
                    <option value="needs">Needs</option>
                    <option value="wants">Wants</option>
                    <option value="invest">Invest</option>
                  </select>
                  <button className="icon" onClick={()=>removeCat(i)}>✕</button>
                </div>
              ))}
            </div>
            <button className="ghost" onClick={addCat}>+ Add Category</button>
          </div>
        </section>
      )}

      {tab==="tx" && (
        <section className="card">
          <div className="txHeader">
            <h2>Transactions ({monthKey})</h2>
            <div className="row">
              <button onClick={addTx}>+ Add</button>
              <button className="ghost" onClick={exportCSV}>Export CSV</button>
            </div>
          </div>

          <div className="txTable">
            <div className="txHead">
              <div>Date</div><div>Category</div><div>Amount</div><div>Note</div><div></div>
            </div>
            {tx.map((t,i)=>(
              <div className="txRow" key={t.id}>
                <input type="date" value={t.date||todayISO()} onChange={e=>updateTx(i,"date",e.target.value)} />
                <select value={t.categoryId} onChange={e=>updateTx(i,"categoryId",e.target.value)}>
                  <option value="">— Select —</option>
                  {cats.map(c=> <option key={c.id} value={c.id}>{c.label||`(${c.bucket})`}</option>)}
                </select>
                <input type="number" step="0.01" value={t.amount} onChange={e=>updateTx(i,"amount",e.target.value)} />
                <input value={t.note||""} onChange={e=>updateTx(i,"note",e.target.value)} placeholder="optional" />
                <button className="icon" onClick={()=>removeTx(i)}>✕</button>
              </div>
            ))}
          </div>

          <div className="caps">
            <Cap label="Needs" cap={caps.needs} spent={sumByBucket.needs} danger={over.needs} />
            <Cap label="Wants" cap={caps.wants} spent={sumByBucket.wants} danger={over.wants} />
            <Cap label="Invest" cap={caps.invest} spent={sumByBucket.invest} danger={over.invest} />
          </div>
        </section>
      )}

      {tab==="insights" && (
        <section className="grid">
          <div className="card">
            <h2>By Category (this month)</h2>
            <div className="small muted">How your spending distributes across categories for {monthKey}.</div>
            <div className="list">
              {cats.map(c=>{
                const spent = sumByCat.get(c.id) || 0;
                return (
                  <div className="listRow" key={c.id}>
                    <span className={`tag ${c.bucket}`}>{c.bucket}</span>
                    <span className="label">{c.label||"(no label)"}</span>
                    <strong>{fx.format(spent)}</strong>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <h2>12‑Month Savings Projection</h2>
            <div className="small muted">Assuming you hit your Invest allocation each month.</div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={projection}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(v)=>fx.format(v)} />
                <Legend />
                <Bar dataKey="saved" name="Monthly Invest" fill="#F59E0B" />
                <Bar dataKey="cum" name="Cumulative" fill="#4F46E5" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}

/* components */

function Pct({ label, value, onChange }) {
  return (
    <>
      <div className="split"><span>{label}</span><strong>{value}%</strong></div>
      <input type="range" min="0" max="100" value={value} onChange={e=>onChange(e.target.value)} />
    </>
  );
}

function Cap({ label, cap, spent, danger }) {
  const left = cap - spent;
  const pct = cap>0 ? (spent / cap * 100) : 0;
  return (
    <div className={`capItem ${danger?"danger":""}`}>
      <div className="split">
        <strong>{label}</strong>
        <span>{Math.round(pct)}%</span>
      </div>
      <div className="track"><div className="fill" style={{width: `${clamp(pct,0,100)}%`}} /></div>
      <div className="row small">
        <span>Cap: <b>{fx.format(cap)}</b></span>
        <span>Spent: <b>{fx.format(spent)}</b></span>
        <span>Left: <b>{fx.format(left)}</b></span>
      </div>
    </div>
  );
}

/* utils */

function mLabel(offset){
  const d = new Date(); d.setMonth(d.getMonth()+offset);
  return d.toLocaleString("en-GB", { month:"short" });
}
function uid(){ return Math.random().toString(36).slice(2,9); }
function download(filename, text){
  const blob = new Blob([text], {type: "text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
}
