"use strict";

(function (global) {
  function colorForRating(r) {
    const n = parseFloat(r);
    if (!n || isNaN(n)) return "#9aa0a6";
    if (n >= 4.5) return "#188038";
    if (n >= 4.0) return "#f9ab00";
    return "#d93025";
  }

  function colorForGrade(g) {
    if (g === "A+") return "#10b981";
    if (g === "A") return "#059669";
    if (g === "B") return "#3b82f6";
    if (g === "C") return "#f59e0b";
    return "#ef4444";
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildMapHtml(leads) {
    const pts = leads.filter((l) => parseFloat(l.lat) && parseFloat(l.lng));
    const data = pts.map((l) => ({
      name: l.name || "",
      rating: l.rating || "",
      reviews: l.reviews || "",
      address: l.address || "",
      phone: l.phone || "",
      website: l.website || "",
      email: l.email || "",
      category: l.category || "",
      leadScore: l.leadScore || 0,
      leadGrade: l.leadGrade || "D",
      mapsScore: l.mapsScore || 0,
      mapsGrade: l.mapsGrade || "D",
      opportunityFlags: Array.isArray(l.opportunityFlags) ? l.opportunityFlags : [],
      pixels: l.pixels || "",
      cms: l.cms || "",
      businessAge: l.businessAge || "",
      lat: parseFloat(l.lat),
      lng: parseFloat(l.lng),
    }));

    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of data) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    if (!isFinite(minLat)) return "<html><body><p>No leads with coordinates to map.</p></body></html>";

    const pad = 0.02;
    minLat -= pad; maxLat += pad; minLng -= pad; maxLng += pad;
    const W = 1200, H = 900;
    const latSpan = maxLat - minLat || 0.01;
    const lngSpan = maxLng - minLng || 0.01;
    const scale = Math.min(W / lngSpan, H / latSpan);
    const ox = (W - lngSpan * scale) / 2;
    const oy = (H - latSpan * scale) / 2;

    function X(lng) { return ox + (lng - minLng) * scale; }
    function Y(lat) { return oy + (maxLat - lat) * scale; }

    let markers = "";
    data.forEach((p, i) => {
      const r = 5 + (parseFloat(p.rating) || 0) * 1.6;
      markers += `<circle class="m" data-i="${i}" cx="${X(p.lng).toFixed(1)}" cy="${Y(p.lat).toFixed(1)}" r="${r.toFixed(1)}" fill="${colorForRating(p.rating)}" stroke="#fff" stroke-width="1.5"/>`;
    });

    const dataJson = JSON.stringify(data);

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Leads Map</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#1e293b}
  h1{font-size:20px;margin:16px 20px;font-weight:700}
  .wrap{display:flex;gap:16px;padding:0 20px 20px}
  svg{background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 4px 12px rgba(0,0,0,.05)}
  .m{cursor:pointer;transition:transform 0.15s ease}
  .m:hover{stroke:#0f172a;stroke-width:2.5px}
  #panel{width:320px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:18px;height:fit-content;box-shadow:0 4px 12px rgba(0,0,0,.05)}
  #panel h2{font-size:16px;margin:0 0 10px;color:#0f172a}
  #panel p{margin:6px 0;font-size:13px;line-height:1.5;word-break:break-word}
  #panel .empty{color:#64748b;font-size:13px}
  .score-badge{display:inline-block;padding:3px 8px;border-radius:6px;font-weight:700;font-size:12px;color:#fff;margin-left:4px}
  .flag-tag{display:inline-block;padding:2px 6px;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;border-radius:4px;font-size:11px;font-weight:600;margin:2px 2px 2px 0}
  .legend{font-size:12px;margin:10px 20px 12px;color:#475569}
  .legend span{display:inline-block;width:10px;height:10px;border-radius:50%;margin:0 4px 0 14px;vertical-align:middle}
  a{color:#2563eb;text-decoration:none}
  a:hover{text-decoration:underline}
</style>
</head>
<body>
<h1>Leads Map — ${data.length} Business${data.length===1?"":"es"}</h1>
<div class="legend">Rating color: <span style="background:#188038"></span>4.5+<span style="background:#f9ab00"></span>4.0–4.5<span style="background:#d93025"></span>&lt;4.0<span style="background:#9aa0a6"></span>No rating</div>
<div class="wrap">
  <svg id="svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <g id="grid"></g>
    <g id="markers">${markers}</g>
  </svg>
  <div id="panel"><div class="empty">Click a marker to see business details, Scores & B2B Opportunities.</div></div>
</div>
<script>
const data = ${dataJson};
const svg = document.getElementById('svg');
const panel = document.getElementById('panel');

function gradeColor(g) {
  if (g === 'A+') return '#10b981';
  if (g === 'A') return '#059669';
  if (g === 'B') return '#3b82f6';
  if (g === 'C') return '#f59e0b';
  return '#ef4444';
}

function show(i){
  const p = data[i];
  if(!p) return;
  const rows = [];
  if(p.leadScore != null) {
    const bg = gradeColor(p.leadGrade);
    rows.push('<b>Lead Score:</b> <span class="score-badge" style="background:'+bg+'">'+p.leadScore+' / 100 ('+p.leadGrade+')</span>');
  }
  if(p.mapsScore != null) {
    const bg2 = gradeColor(p.mapsGrade);
    rows.push('<b>Maps Score:</b> <span class="score-badge" style="background:'+bg2+'">'+p.mapsScore+' / 100 ('+p.mapsGrade+')</span>');
  }
  if(p.opportunityFlags && p.opportunityFlags.length) {
    rows.push('<b>Opportunities:</b><br/>'+p.opportunityFlags.map(f=>'<span class="flag-tag">'+esc(f)+'</span>').join(' '));
  }
  if(p.category) rows.push('<b>Category:</b> '+esc(p.category));
  if(p.rating) rows.push('<b>Rating:</b> '+esc(p.rating)+' ('+esc(p.reviews||'0')+' reviews)');
  if(p.businessAge) rows.push('<b>Business Age:</b> '+esc(p.businessAge)+' years');
  if(p.address) rows.push('📍 '+esc(p.address));
  if(p.phone) rows.push('📞 <a href="tel:'+esc(p.phone)+'">'+esc(p.phone)+'</a>');
  if(p.website) rows.push('🌐 <a href="'+esc(p.website)+'" target="_blank">'+esc(p.website)+'</a>');
  if(p.email) rows.push('✉️ '+esc(p.email));
  if(p.cms) rows.push('⚙️ <b>CMS:</b> '+esc(p.cms));
  if(p.pixels) rows.push('🎯 <b>Pixels:</b> '+esc(p.pixels));
  if(p.lat && p.lng) rows.push('<small style="color:#94a3b8">Coords: '+p.lat+', '+p.lng+'</small>');
  panel.innerHTML = '<h2>'+esc(p.name)+'</h2>'+rows.map(r=>'<p>'+r+'</p>').join('');
}
document.querySelectorAll('.m').forEach(c=>{
  c.addEventListener('click', ()=>show(parseInt(c.dataset.i,10)));
  c.addEventListener('mouseenter', ()=>{ c.setAttribute('stroke-width','3'); });
  c.addEventListener('mouseleave', ()=>{ c.setAttribute('stroke-width','1.5'); });
});
// light grid
(function(){
  const g = document.getElementById('grid');
  const step = 100;
  for(let x=step;x<${W};x+=step){
    const l=document.createElementNS('http://www.w3.org/2000/svg','line');
    l.setAttribute('x1',x);l.setAttribute('y1',0);l.setAttribute('x2',x);l.setAttribute('y2',${H});
    l.setAttribute('stroke','#f1f5f9');g.appendChild(l);
  }
  for(let y=step;y<${H};y+=step){
    const l=document.createElementNS('http://www.w3.org/2000/svg','line');
    l.setAttribute('x1',0);l.setAttribute('y1',y);l.setAttribute('x2',${W});l.setAttribute('y2',${H});
    l.setAttribute('stroke','#f1f5f9');g.appendChild(l);
  }
})();
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
</script>
</body>
</html>`;
  }

  global.buildMapHtml = buildMapHtml;
})(typeof globalThis !== "undefined" ? globalThis : this);