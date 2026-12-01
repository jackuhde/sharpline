// Syntax check: every script file and the inline script in index.html must parse.
const fs=require("fs"),vm=require("vm");let bad=0;
const h=fs.readFileSync("index.html","utf8");const inl=[...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
inl.forEach((s,i)=>{try{new vm.Script(s,{filename:"index.html#"+i})}catch(e){bad++;console.log("index.html inline",i,e.message)}});
[...h.matchAll(/<script src="([^"?]+)/g)].map(m=>m[1]).forEach(f=>{try{new vm.Script(fs.readFileSync(f,"utf8"),{filename:f})}catch(e){bad++;console.log(f,e.message)}});
console.log(bad?bad+" syntax errors":"syntax ok");process.exitCode=bad?1:0;
