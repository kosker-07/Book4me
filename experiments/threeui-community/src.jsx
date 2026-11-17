import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FluidFieldBackground } from '@designcodeio/threeui';
import '@designcodeio/threeui/style.css';
import './style.css';

const hubs = [
  {name:'Antalya', region:'Türkiye · Operations', x:56.2,y:34.1, supply:'Hotel supply & contracting'},
  {name:'Dubai', region:'UAE · GCC Hub', x:61.5,y:40.8, supply:'GCC distribution network'},
  {name:'London', region:'United Kingdom · Europe', x:47.6,y:25.8, supply:'European B2B partners'},
  {name:'Singapore', region:'Singapore · APAC', x:77.8,y:56.6, supply:'Asia-Pacific connectivity'},
  {name:'New York', region:'United States · Americas', x:27.1,y:32.5, supply:'Americas distribution'},
  {name:'Cairo', region:'Egypt · MENA', x:54.7,y:40.4, supply:'North Africa hotel supply'}
];
const shapes=[
'M 9 24 L 14 15 24 12 31 17 29 23 34 27 30 32 28 39 24 42 22 51 17 48 16 41 12 37 9 29 Z',
'M 27 48 L 33 51 36 58 35 65 32 70 31 78 27 87 24 80 23 70 20 63 21 54 Z',
'M 41 21 L 46 16 51 19 56 16 60 20 66 17 73 20 81 18 89 24 93 32 87 36 82 34 80 40 75 41 70 37 66 42 61 37 57 32 52 31 48 27 44 30 Z',
'M 47 40 L 55 39 61 45 62 54 58 64 54 74 49 69 46 58 44 48 Z',
'M 72 44 L 78 46 82 53 79 59 74 55 Z',
'M 82 68 L 89 65 95 72 94 80 88 83 82 77 Z',
'M 14 9 L 21 6 25 9 23 13 17 14 Z',
'M 45 15 L 48 12 51 15 50 19 47 20 Z'
];
function WorldMap(){
 const [selected,setSelected]=useState(1);
 const [motion,setMotion]=useState(true);
 const active=hubs[selected];
 return <div className="map-shell" id="network">
  <div className="map-head"><div><span className="eyebrow">GLOBAL PARTNER NETWORK</span><h2>Connected across continents.</h2><p>Explore the BED4BOOK network concept. Locations and connections are illustrative, not live data.</p></div><button className="outline map-toggle" onClick={()=>setMotion(!motion)}>{motion?'Pause animation':'Play animation'}</button></div>
  <div className={'map-stage '+(motion?'motion':'still')}>
   <div className="map-threeui" aria-hidden="true"><FluidFieldBackground /></div>
   <svg className="world-svg" viewBox="0 0 1000 620" role="img" aria-label="Interactive global partner network map" preserveAspectRatio="xMidYMid meet">
    <defs><pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#ffffff" opacity=".24"/></pattern><linearGradient id="land" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#262a32"/><stop offset="1" stopColor="#14171e"/></linearGradient><filter id="glow"><feGaussianBlur stdDeviation="4"/></filter></defs>
    <rect width="1000" height="620" fill="url(#dots)" opacity=".36"/>
    {[100,200,300,400,500].map(y=><path key={y} d={'M 0 '+y+' H 1000'} stroke="#ffffff" opacity=".055"/>)}
    {[100,200,300,400,500,600,700,800,900].map(x=><path key={x} d={'M '+x+' 0 V 620'} stroke="#ffffff" opacity=".055"/>)}
    <g transform="translate(0 4) scale(10 6.0)">{shapes.map((d,i)=><path key={i} d={d} fill="url(#land)" stroke="#59606b" strokeWidth=".22" strokeLinejoin="round" opacity=".92"/>)}</g>
    {hubs.map((h,i)=>i===1?null:<g key={h.name}><path className="route-halo" d={'M '+(h.x*10)+' '+(h.y*6+4)+' Q '+((h.x+61.5)*5)+' '+(Math.min(h.y,40.8)*6-95)+' '+615+' '+(40.8*6+4)} fill="none" stroke="#ff294b" strokeWidth="5" opacity=".12" filter="url(#glow)"/><path className="route" d={'M '+(h.x*10)+' '+(h.y*6+4)+' Q '+((h.x+61.5)*5)+' '+(Math.min(h.y,40.8)*6-95)+' '+615+' '+(40.8*6+4)} fill="none" stroke="#ff3956" strokeWidth="1.7" strokeDasharray="5 8" opacity=".75"/></g>)}
    {hubs.map((h,i)=><g key={h.name} className={'map-point '+(selected===i?'selected':'')} onClick={()=>setSelected(i)} role="button" tabIndex="0" onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(i)}}} aria-label={'Select '+h.name} transform={'translate('+(h.x*10)+' '+(h.y*6+4)+')'}><circle r="23" fill="#e52b46" opacity={selected===i?'.2':'.06'}/><circle className="pulse" r="12" fill="none" stroke="#f43a57" strokeWidth="1"/><circle r="5" fill="#ff3a57" stroke="#fff" strokeWidth="1.5"/><text y="-20" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{h.name}</text></g>)}
   </svg>
   <div className="map-stat"><span className="stat-dot"/> INTERACTIVE NETWORK CONCEPT <small>6 demo hubs · select a point</small></div>
   <div className="map-info"><span className="eyebrow">SELECTED HUB</span><h3>{active.name}</h3><p>{active.region}</p><div className="info-rule"/><strong>{active.supply}</strong><span className="info-note">Demonstration data</span></div>
  </div>
  <div className="hub-buttons">{hubs.map((h,i)=><button key={h.name} className={'hub-btn '+(selected===i?'active':'')} onClick={()=>setSelected(i)}>{h.name}</button>)}</div>
 </div>;
}
function App(){return <><header><div className="brand">bed<span>4</span>book<span>.com</span><small>HOTEL WHOLESALE PLATFORM</small></div><nav><a href="#solutions">Solutions</a><a href="#network">Global Partners</a><a href="#ai">AI Automation</a></nav><a className="outline" href="#network">Explore</a></header><main><section className="hero"><div className="threeui-bg" aria-hidden="true"><FluidFieldBackground /></div><div className="veil"/><div className="hero-content"><div className="eyebrow">BED4BOOK · INTERACTIVE MAP EXPERIMENT</div><h1>Global distribution.<br/><em>Connected.</em></h1><p>The BED4BOOK interface stays familiar. Only the global network map receives new visual effects and interactive connections.</p><a className="cta" href="#network">Explore Global Network</a><div className="disclaimer">Isolated design demo · No live partner data · No production changes</div></div></section><WorldMap/><section id="solutions"><div className="eyebrow">THE ORIGINAL INTERFACE, PRESERVED</div><h2>Technology without compromise.</h2><div className="cards"><article><b>01 / Smart Distribution</b><p>Existing BED4BOOK navigation and button styling are retained.</p></article><article><b>02 / Global Partners</b><p>Animated routes, selectable hubs, and an atmospheric ThreeUI background.</p></article><article id="ai"><b>03 / AI Automation</b><p>Map effects remain isolated from booking and operational workflows.</p></article></div></section></main><footer>BED4BOOK · TRAVEL TECHNOLOGY | HOTEL MARKETPLACE | GLOBAL DISTRIBUTION</footer></>}
createRoot(document.getElementById('root')).render(<App/>);
