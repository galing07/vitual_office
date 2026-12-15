export const maxBytes=25*1024*1024;
const office='application/vnd.openxmlformats-officedocument.';
export const formats={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',pdf:'application/pdf',txt:'text/plain',md:'text/markdown',csv:'text/csv',json:'application/json',xlsx:office+'spreadsheetml.sheet',docx:office+'wordprocessingml.document',pptx:office+'presentationml.presentation'};
export function describe(name,size){
 if(typeof name!=='string'||!name.trim()||name.length>180||/[\\/\p{Cc}\p{Cf}]/u.test(name))throw Error('Nama berkas tidak sah.');
 const ext=name.split('.').at(-1).toLowerCase();
 if(!name.includes('.')||!Object.hasOwn(formats,ext))throw Error('Format berkas belum didukung.');
 if(!Number.isSafeInteger(size)||size<1||size>maxBytes)throw Error('Ukuran berkas harus antara 1 byte dan 25 MiB.');
 return {name:name.trim(),size,mime:formats[ext]};
}
