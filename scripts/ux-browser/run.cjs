const {spawnSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
for(const file of ['ui1-ux-test.cjs','ui23-ux-test.cjs','ui3-launcher-test.cjs','ui4-ux-test.cjs']){
  console.log('UX isolated: '+file);
  const run=spawnSync(process.execPath,[path.join(__dirname,file)],{cwd:root,env:process.env,stdio:'inherit'});
  if(run.error) throw run.error;
  if(run.status!==0) process.exit(run.status??1);
}
