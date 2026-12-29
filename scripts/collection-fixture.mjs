import { randomUUID } from 'node:crypto';
export const collectionFixture = { project: null, photos: [], design: null, uploads: [], token: 'b'.repeat(64), guestToken: 'c'.repeat(64), inviteId: randomUUID(), closed: false, saveCount: 0, failUploads: false };
function previewUrl(photo) {
  if (!collectionFixture.rotatePreviewUrls || !photo.previewUrl) return photo.previewUrl;
  const url = new URL(photo.previewUrl);
  url.searchParams.set('preview-photo', photo.id);
  url.searchParams.set('X-Amz-Date', new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''));
  url.searchParams.set('X-Amz-Expires', '600');
  url.searchParams.set('X-Amz-Signature', String(collectionFixture.previewSequence = (collectionFixture.previewSequence || 0) + 1));
  return url.href;
}
export const fixtureSelection = { productId: 'clalbumoproduct000000000001', choices: { size: 'square', cover: 'hard', paper: 'matte', pages: 'twenty' }, quantity: 2, personalText: 'Our summer' };
export const fixtureConfiguration = { productName: 'Everyday album', pageCount: 20, minimumPhotos: 24, recommendedPhotos: 26, quantity: 2, personalText: 'Our summer', options: [
  { kind: 'dimension', label: 'Size', value: '8 × 8 inches', width: 8, height: 8, unit: 'in' }, { kind: 'cover', label: 'Cover', value: 'Hardcover' }, { kind: 'paper', label: 'Paper', value: 'Matte' }, { kind: 'pages', label: 'Pages', value: '20 pages' },
] };
export async function handleCollection(req, res, albums, owner, origin) {
  const url = new URL(req.url, origin), path = url.pathname;
  const elements=[{id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',kind:'ELEMENT',name:'Paris illustration',category:'International travel',tags:['travel'],active:true,revision:1,width:1800,height:1800,previewUrl:origin+'/images/family.webp'}];
  if (path === "/api/studio/projects/cover-themes" && collectionFixture.coverThemes) {
    res.end(JSON.stringify({ success: true, data: collectionFixture.coverThemes }));
    return true;
  }
  if(path==='/api/studio/projects/library'){res.end(JSON.stringify({success:true,data:{items:url.searchParams.get('kind')==='ELEMENT'?elements:[],categories:['International travel'],nextCursor:null}}));return true;}

  if (!(path.includes('/configuration') || path.startsWith('/fixture-upload/') || path.startsWith('/api/studio/guest') || /\/projects\/[^/]+\/(photos|design|invites|quality|proof)/.test(path))) return false;
  const send = (data, status = 200) => { res.statusCode = status; res.end(JSON.stringify({ success: true, data })); return true; };
  const fail = (status, message, code) => { res.statusCode = status; res.end(JSON.stringify({ success: false, error: message, code })); return true; };
  let body;
  if (req.method !== 'GET') { const chunks = []; for await (const chunk of req) chunks.push(chunk); const raw = Buffer.concat(chunks); body = path.startsWith('/fixture-upload/') ? raw : JSON.parse(raw.toString() || '{}'); }
  if (path.startsWith('/fixture-upload/')) return collectionFixture.failUploads ? fail(503, 'Connection interrupted') : send({ uploaded: true });
  if (path.endsWith('/configuration')) return send(fixtureConfiguration);
  const state = collectionFixture, project = state.project;
  const isGuest = path.startsWith('/api/studio/guest');
  if (path.endsWith('/exchange')) return body.token === state.token && !state.closed ? send({ token: state.guestToken, projectId: project.id, title: project.title, expiresAt: new Date(Date.now()+3600000).toISOString() }) : fail(403, 'This link has been closed.');
  if (isGuest && (req.headers.authorization !== 'StudioGuest ' + state.guestToken || state.closed)) return fail(403, 'Upload session unavailable.');
  if (!isGuest && (!project || project.owner !== owner)) return fail(404, 'Album unavailable.');
  if (path.endsWith('/invites/close')) { state.closed = true; return send({ closed: true }); }
  if (path.endsWith('/invites')) { state.closed = false; return send({ id: state.inviteId, token: state.token, expiresAt: new Date(Date.now()+86400000).toISOString() }); }
  if (path.endsWith('/quality')) return send({revision:project.revision,accepted:state.proofRevision===project.revision,canApprove:true,reportHash:'a'.repeat(64),specificationsPending:false,widthMm:203.2,heightMm:203.2,bleedWidthMm:209.2,bleedHeightMm:209.2,profile:{supplier:'Test printer',targetDpi:300,minimumDpi:150,bleedMm:3,safeMm:5},issues:[],lowCount:0,warningCount:0,repeatedCount:1,slots:[{page:-1,slot:0,label:'Cover',dpi:350,status:'good',repeated:true}]});
  if (path.endsWith('/proof')) { if(body.baseRevision!==project.revision)return fail(409,'Design changed.');state.proofRevision=project.revision;return send({accepted:true}); }
  const processing = state.photos.filter(photo=>['UPLOADING','PROCESSING'].includes(photo.status)).length;
  const photoMetadata = (indexed) => state.photos.filter(photo => photo.status === 'READY' && photo.selected).map(photo=>({
    ...photo,
    previewUrl: indexed ? `studio-photo:/api/studio/projects/${project.id}/design/media#${photo.id}` : previewUrl(photo),
  }));
  if (path.endsWith('/photos/status')) return send({
    version: (state.statusGeneration ?? 0) + ":" + state.photos.map(photo => photo.id + photo.status + photo.selected + photo.previewUrl).join(":"),
    processing,
  });
  if (path.endsWith('/design/photos')) return send({ processing, photos: photoMetadata(!!state.indexedMedia) });
  if (path.endsWith('/design/media')) {
    const ids = url.searchParams.get('ids').split(',');
    return send(state.photos.filter(photo => photo.status === 'READY' && photo.selected && ids.includes(photo.id)).map(photo => {
      const signed = new URL(previewUrl(photo));
      signed.searchParams.set('rendition',url.searchParams.get('size'));
      return { id: photo.id, url: signed.href };
    }));
  }
  if (path.endsWith('/design')) {
    if (req.method === 'GET') return send({ revision: project.revision, title: project.title, archived: false, configuration: project.configuration ?? fixtureConfiguration, pageCount: project.pageCount ?? 20, document: state.design, elements, processing, photos: photoMetadata(!!state.indexedMedia && url.searchParams.get('media') === 'indexed') });
    if (state.failSaves) return fail(503, 'Connection interrupted.');
    if (body.baseRevision !== project.revision) return fail(409, 'This album changed in another tab.', 'STUDIO_REVISION_CONFLICT');
    state.design = body.document; state.saveCount++; project.revision++; return send({ revision: project.revision });
  }
  if (path.endsWith('/complete')) { const photo = state.photos.find(photo => photo.id === path.split('/').at(-2)); photo.status = 'READY'; return send({ id: photo.id, status: photo.status }); }
  if (req.method === 'PATCH') { const photo = state.photos.find(photo => photo.id === path.split('/').at(-1)); photo.selected = body.selected; return send({ selected: photo.selected }); }
  if (req.method === 'POST') {
    let photo = state.photos.find(photo => photo.requestId === body.requestId);
    if (!photo) { photo = { id: randomUUID(), requestId: body.requestId, filename: body.filename, status: 'UPLOADING', selected: true, contributor: isGuest ? 'Mira' : 'You', isGuest, width: 800, height: 1000, previewUrl: origin + '/images/' + (state.photos.length % 2 ? 'coast.webp' : 'family.webp'), errorCode: null }; state.photos.unshift(photo); }
    return send({ id: photo.id, status: photo.status, uploadUrl: 'http://127.0.0.1:4107/fixture-upload/' + photo.id, headers: { 'Content-Type': 'application/octet-stream' } });
  }
  if (isGuest) return send(state.photos.filter(photo => photo.isGuest).map(photo => ({ id:photo.id, filename:photo.filename, status:photo.status, previewUrl:photo.status === 'READY' ? previewUrl(photo) : null })));
  const ready = state.photos.filter(photo => photo.status === 'READY' && photo.selected).length;
  return send({ ready, processing: state.photos.filter(photo => ['UPLOADING', 'PROCESSING'].includes(photo.status)).length, minimumPhotos: 24, recommendedPhotos: 26, canDesign: ready >= 24 && !project.archivedAt, items: state.photos.map(photo => { const used = state.design && [state.design.cover.photo, ...state.design.pages.flatMap(p => p.photos)].some(p => p?.assetId === photo.id); return { ...photo, previewUrl: previewUrl(photo), usedInDesign: !!used, exclusionBlocked: used ? 'Replace in design first' : state.design && ready <= 24 && photo.selected ? 'Add another photo first' : null }; }), nextCursor: null });
}
