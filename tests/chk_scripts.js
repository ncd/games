const fs=require('fs'),cp=require('child_process');
const f=process.argv[2];const h=fs.readFileSync(f,'utf8');
const re=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;let m,i=0,bad=0;
while((m=re.exec(h))){i++;const p='/tmp/chk_'+i+'.js';fs.writeFileSync(p,m[1]);
 try{cp.execSync('node --check '+p,{stdio:'pipe'});}catch(e){bad++;console.log('script',i,'FAIL\n',e.stderr.toString().split('\n').slice(0,6).join('\n'));}}
console.log(i,'scripts checked,',bad,'bad');
