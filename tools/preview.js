"use strict";
// Generate the README figure from three independent replays of the same initial lattice.
const fs = require("node:fs");
const path = require("node:path");
const {TC, Lattice} = require("../web/ising.js");

const size = 64, seed = 2026, sweeps = 1000;
const dark = "#133637", lime = "#bdf26d", gray = "#506a65";
const parts = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1320 666" width="1320" height="666" role="img">',
  '<title>SpinScope | Ising snapshots at three temperatures</title>',
  '<rect width="1320" height="666" rx="24" fill="#f3f5ef"/>',
  '<g font-family="Arial, sans-serif" fill="' + dark + '">'
];

function label(x,y,str,size,bold=false,color=dark,mono=false) {
  const family = mono ? 'font-family="Consolas, monospace"' : '';
  parts.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold?700:400}" fill="${color}" ${family}>${str}</text>`);
}

parts.push('<path fill="#93ce3b" d="M52 39h12v12H52zM66 53h12v12H66zM80 67h12v12H80z"/>',
  '<path fill="#133637" d="M66 39h26v26H80V51H66zM52 53h12v14h14v12H52z"/>');
label(106,77,"SpinScope",46,true);
label(927,69,"2D ISING  /  METROPOLIS",23,true,gray,true);
parts.push('<path stroke="#cdd9d1" d="M52 105H1268M52 595H1268"/>');
[1.5,TC,3.5].forEach((t,index)=>{
  const model = new Lattice(size,seed);
  for (let n=0;n<sweeps;n++) model.sweep(t);
  const x = 52 + 416*index;
  label(x,151,["Low T","Near criticality","High T"][index],26,true);
  label(x+242,150,"T = "+t.toFixed(3),23,false,gray,true);
  const pixels = [];
  for (let y=0;y<size;y++) {
    for (let i=0;i<size;) {
      if (model.spins[y*size+i] === -1) { i++; continue; }
      let j = i+1;
      while (j<size && model.spins[y*size+j] === 1) j++;
      pixels.push(`M${i} ${y}h${j-i}v1H${i}z`);
      i = j;
    }
  }
  parts.push(`<g transform="translate(${x} 173) scale(6)" shape-rendering="crispEdges">`,
    `<rect width="64" height="64" fill="${dark}"/>`,
    `<path d="${pixels.join("")}" fill="${lime}"/></g>`);
  label(x,585,"|M|/N = "+Math.abs(model.moment/model.n).toFixed(3),19,false,gray,true);
  label(x+224,585,"E/N = "+(model.energy/model.n).toFixed(3),19,false,gray,true);
});
label(52,638,`${size} × ${size}    /    ${sweeps} sweeps    /    seed ${seed}    /    snapshots`,19,false,gray,true);
parts.push('<rect x="1106" y="619" width="20" height="20" rx="3" fill="#bdf26d"/>',
  '<rect x="1204" y="619" width="20" height="20" rx="3" fill="#133637"/>');
label(1136,637,"+1",21,true);
label(1234,637,"−1",21,true);
parts.push("</g></svg>");
const folder = path.join(__dirname,"..","examples");
fs.mkdirSync(folder,{recursive:true});
fs.writeFileSync(path.join(folder,"snapshots.svg"),parts.join("\n")+"\n");
