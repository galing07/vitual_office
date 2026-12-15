import {mkdir,readFile,readdir,writeFile,copyFile} from 'node:fs/promises';

const ref = process.env.PROJECT_REF || '';
const key = process.env.SUPABASE_PUBLISHABLE_KEY || '';
if (!/^[a-z0-9]{20}$/.test(ref) || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
  throw new Error('Isi PROJECT_REF dan SUPABASE_PUBLISHABLE_KEY di .env');
}
const base = 'https://' + ref + '.supabase.co';
const root = '.deploy/supabase';
await mkdir(root+'/functions/muse-team',{recursive:true});
await mkdir(root+'/migrations',{recursive:true});
await writeFile(root+'/config.toml','project_id = "ruang-muse"\n[functions.muse-team]\nverify_jwt = false\n');
for (const file of await readdir('backend')) {
  if (/\.(js|ts)$/.test(file)) await copyFile('backend/'+file,root+'/functions/muse-team/'+file);
}
const migrations = ['schema','linked-schema','scheduler','drive','ping-version','realtime'];
for (const [i, name] of migrations.entries()) {
  const sql = await readFile('backend/'+name+'.sql','utf8');
  await writeFile(root+'/migrations/2026120400000'+i+'_'+name.replaceAll('-','_')+'.sql',
    sql.replaceAll('https://YOUR_PROJECT_REF.supabase.co/functions/v1/muse-team/drive-sync',base+'/functions/v1/muse-team/drive-sync'));
}
await writeFile('dist/config.js','export const base='+JSON.stringify(base)+';\nexport const key='+JSON.stringify(key)+';\n');
console.log('Frontend dan berkas deploy Supabase disiapkan untuk '+ref);
