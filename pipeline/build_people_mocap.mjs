import fs from 'fs'; import vm from 'vm';
const s = fs.readFileSync(process.argv[2],'utf8'); let i = s.search(/walk:\{duration:/); while (s[i]!=='{') i--; 
// match braces, skipping template/regular strings
let d=0,j=i,q=null; for(;j<s.length;j++){const c=s[j]; if(q){ if(c===q) q=null; continue;} if(c==='`'||c==='"'||c==="'"){q=c;continue;} if(c==='{')d++; if(c==='}'){d--; if(!d)break;}}
const o = vm.runInNewContext('('+s.slice(i,j+1)+')',{},{timeout:5000}); 
for (const k in o) console.log(k, o[k].duration, o[k].loop, o[k].travel, o[k].frames, o[k].bones.length, o[k].hands||'', JSON.stringify(o[k].dir).slice(0,120));
fs.writeFileSync(process.argv[3], JSON.stringify(o));
