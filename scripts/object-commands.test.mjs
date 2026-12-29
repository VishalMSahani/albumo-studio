import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const model=url(compile(await readFile(new URL('../src/features/design/layout-model.ts',import.meta.url),'utf8')));
const code=compile(await readFile(new URL('../src/features/design/object-commands.ts',import.meta.url),'utf8')).replace('"./layout-model"',JSON.stringify(model));
const {readObject,deleteObject,pasteObject,canPasteObject,shiftObjectLayer}=await import(url(code));
const text={id:'text',x:10,y:20,width:50,height:20,text:'Our story',font:'serif',fontSize:22,color:'#334455',align:'left',bold:true,italic:true,underline:true,strikethrough:true};
const element={id:'element',assetId:'png-original',x:70,y:60,width:20,height:30};
const doc=()=>({version:1,template:'travel',cover:{title:'Trip',photo:{assetId:'cover',x:50,y:50}},pages:[{id:'page',layout:'three-columns',caption:'',photos:[{assetId:'first',slot:0,x:50,y:50},{assetId:'third',slot:2,x:50,y:50}],textBlocks:[structuredClone(text)],elements:[structuredClone(element)]}]});
const target=(kind,id)=>({page:0,selection:{kind,id}});
test('deleting a photo removes only its placement and preserves other slots and objects',()=>{
 const original=doc(),result=deleteObject(original,target('photo','0'));
 assert.equal(result.pages[0].photos.length,1);assert.equal(result.pages[0].photos[0].slot,2);
 assert.equal(original.pages[0].photos.length,2);assert.deepEqual(result.pages[0].textBlocks,original.pages[0].textBlocks);assert.equal(result.cover.photo.assetId,'cover');
});
test('copy and duplicate preserve all text formatting, use fresh IDs and remain on the page',()=>{
 const original=doc(),item=readObject(original,target('text','text'));
 const result=pasteObject(original,target('text','text'),item,true);
 const copy=result.document.pages[0].textBlocks[1];assert.notEqual(copy.id,text.id);
 for(const key of ['text','font','fontSize','color','align','bold','italic','underline','strikethrough'])assert.equal(copy[key],text[key]);
 assert(copy.x+copy.width<=100&&copy.y+copy.height<=100);assert.equal(original.pages[0].textBlocks.length,1);
});
test('photo duplication uses an empty space while normal paste replaces only the selected space',()=>{
 const original=doc(),item=readObject(original,target('photo','2'));
 const duplicate=pasteObject(original,target('photo','2'),item,true);assert.equal(duplicate.target.selection.id,'1');assert.equal(duplicate.document.pages[0].photos.length,3);
 assert(!canPasteObject(duplicate.document,target('photo','2'),item,true));
 const pasted=pasteObject(original,target('photo','0'),item);assert.equal(pasted.document.pages[0].photos[0].assetId,'third');assert.equal(pasted.document.pages[0].photos[1].slot,2);
});
test('locked pages and object count limits prevent clipboard mutations',()=>{
 const original=doc(),item=readObject(original,target('element','element'));
 original.pages[0].locked=true;assert.equal(deleteObject(original,target('element','element')),original);assert.equal(pasteObject(original,target('element','element'),item),null);
 original.pages[0].locked=false;original.pages[0].elements=Array.from({length:30},(_,i)=>({...element,id:String(i)}));
 assert(!canPasteObject(original,target('element','0'),item));assert.equal(pasteObject(original,target('element','0'),item),null);
 original.pages[0].textBlocks=Array.from({length:20},(_,i)=>({...text,id:String(i)}));assert(!canPasteObject(original,target('text','0'),{kind:'text',value:text}));
});
test('layer actions move across the neighboring object layer and remain bounded',()=>{
 const original=doc(),forward=shiftObjectLayer(original,target('element','element'),1);
 assert(forward.pages[0].elements[0].zIndex>30);
 const back=shiftObjectLayer(original,target('text','text'),-1);assert(back.pages[0].textBlocks[0].zIndex<20);
});

const geometryCode=compile(await readFile(new URL('../src/features/design/editing-geometry.ts',import.meta.url),'utf8')).replace('"./layout-model"',JSON.stringify(model));
const geometryUrl=url(geometryCode);
const toolsCode=compile(await readFile(new URL('../src/features/design/editing-tools.ts',import.meta.url),'utf8')).replace('"./layout-model"',JSON.stringify(model)).replace('"./object-commands"',JSON.stringify(url(code))).replace('"./editing-geometry"',JSON.stringify(geometryUrl));
const {selectedFrame,updateObjectFrame,changePageMargin,changePageLayout}=await import(url(toolsCode));

test('position tools clamp frames without changing another object or photo crop',()=>{
 const original=doc(),result=updateObjectFrame(original,target('photo','2'),{x:99,y:-10,width:40,rotation:200});
 const frame=selectedFrame(result,target('photo','2'));assert(Math.abs(frame.x-54)<0.0001);assert(Math.abs(frame.y-6)<0.0001);assert(Math.abs(frame.width-40)<0.0001);assert.equal(frame.rotation,180);
 assert.deepEqual(result.pages[0].photos,original.pages[0].photos);assert.deepEqual(result.pages[0].textBlocks,original.pages[0].textBlocks);
 assert.equal(original.pages[0].frames,undefined);
});
test('margin tools re-inset custom frames while preserving the arrangement and original document',()=>{
 const original=doc();original.pages[0].frames=[{x:6,y:6,width:40,height:88},{x:54,y:6,width:40,height:88}];
 const full=changePageMargin(original,0,0),standard=changePageMargin(full,0,6);
 assert.equal(full.pages[0].frames[0].x,0);assert.equal(full.pages[0].frames[0].height,100);assert.equal(original.pages[0].appearance,undefined);
 for(let i=0;i<2;i++)for(const key of ['x','y','width','height'])assert(Math.abs(standard.pages[0].frames[i][key]-original.pages[0].frames[i][key])<0.001);
 assert.deepEqual(full.pages[0].elements,original.pages[0].elements);
});
test('full-page photo keeps the selected photo, clears custom frame overrides and keeps other objects',()=>{
 const original=doc();original.pages[0].frames=[{x:10,y:10,width:20,height:20}];
 const result=changePageLayout(original,0,'full',true,2);assert.equal(result.pages[0].photos.length,1);assert.equal(result.pages[0].photos[0].assetId,'third');assert.equal(result.pages[0].photos[0].slot,0);
 assert.equal(result.pages[0].frames,undefined);assert.equal(result.pages[0].appearance.margin,0);assert.equal(selectedFrame(result,target('photo','0')).width,100);
 assert.deepEqual(result.pages[0].elements,original.pages[0].elements);assert.equal(original.pages[0].photos.length,2);
});
test('layout, margin and position controls preserve locked pages and cover single-photo rules',()=>{
 const original=doc();original.pages[0].locked=true;
 assert.equal(changePageLayout(original,0,'four-grid'),original);assert.equal(changePageMargin(original,0,0),original);assert.equal(updateObjectFrame(original,target('text','text'),{x:20}),original);
 assert.equal(changePageLayout(original,-1,'duo'),original);
 const result=changePageLayout(original,-1,'full',true);assert.equal(result.cover.photo.assetId,'cover');assert.equal(result.cover.appearance.margin,0);assert.equal(selectedFrame(result,{page:-1,selection:{kind:'photo',id:'0'}}).height,100);
});

const {motionBounds,constrainFrame,resizeFrameWithin,frameExtents,frameAtPoint,panPhoto,resizeFromCorner,outsideSafeArea}=await import(geometryUrl);
test('drag and resize remain inside content margins, including non-square rotated frames',()=>{
 const bounds=motionBounds({appearance:{margin:8}});
 for(const ratio of [.5,1,2]) for(const rotation of [-180,-45,0,45,90,180]){
  const f=constrainFrame({x:-100,y:300,width:95,height:80,rotation},bounds,ratio),ext=frameExtents(f,ratio);
  assert(f.x>=8 && f.y>=8 && f.x+f.width<=92.0001 && f.y+f.height<=92.0001);
  assert(f.x+f.width/2-ext.width/2>=7.9999);assert(f.y+f.height/2-ext.height/2>=7.9999);
  assert(f.x+f.width/2+ext.width/2<=92.0001);assert(f.y+f.height/2+ext.height/2<=92.0001);
 }
 const resized=resizeFrameWithin({x:70,y:65,width:15,height:20},80,80,bounds);assert.equal(resized.x,70);assert.equal(resized.y,65);assert.equal(resized.width,22);assert.equal(resized.height,27);
});
test('photo drag bounds reserve cover titles and captions while margin zero supports full bleed',()=>{
 assert.equal(motionBounds({},true,true).height,62);assert.equal(motionBounds({caption:'Words'},false,true).height,74);
 assert.deepEqual(motionBounds({appearance:{margin:0}},false),{x:0,y:0,width:100,height:100});
});
test('drop hit-testing respects rotated photo frames and overlapping layer order',()=>{
 const frames=[{x:6,y:6,width:30,height:40},{x:10,y:10,width:30,height:40,zIndex:20}];
 assert.equal(frameAtPoint(frames,{x:15,y:15}),1);assert.equal(frameAtPoint(frames,{x:1,y:1}),-1);
 const tilted=[{x:30,y:30,width:10,height:40,rotation:90}];assert.equal(frameAtPoint(tilted,{x:18,y:50}),0);assert.equal(frameAtPoint(tilted,{x:35,y:25}),-1);
});
test('photo panning uses crop overflow, zoom and rotation and never exposes blank edges',()=>{
 const frame={width:200,height:200},photo={width:400,height:200};
 assert.deepEqual(panPhoto({x:50,y:50},40,30,frame,photo),{x:30,y:50});
 assert.deepEqual(panPhoto({x:50,y:50},10000,-10000,frame,{...photo,zoom:2}),{x:0,y:100});
 assert.deepEqual(panPhoto({x:50,y:50},0,40,{...frame,rotation:90},photo),{x:30,y:50});
});

test("top-left resize preserves an illustration's proportions and its opposite corner", () => {
  const frame = { x: 25, y: 30, width: 40, height: 20 };
  const bounds = motionBounds({}, false, false, true);
  const resized = resizeFromCorner(frame, -20, -10, { x: -1, y: -1 }, bounds, 1, true);
  assert.equal(resized.width / resized.height, 2);
  assert.equal(resized.x + resized.width, 65);
  assert.equal(resized.y + resized.height, 50);
  assert(outsideSafeArea(resized, { x: 6, y: 6 }, 1));
});

test("illustration panning uses the contained artwork and respects horizontal flip", () => {
  const from = { x: 50, y: 50 }, frame = { width: 200, height: 200 };
  const artwork = { width: 400, height: 200, zoom: 2, fit: "contain" };
  assert.deepEqual(panPhoto(from, 40, 40, frame, artwork), { x: 30, y: 50 });
  assert.deepEqual(panPhoto(from, 40, 40, frame, { ...artwork, flipX: true }), { x: 70, y: 50 });
});

const trimCode = compile(await readFile(new URL("../src/features/design/element-trim.ts", import.meta.url), "utf8"))
  .replace('"./layout-model"', JSON.stringify(model));
const { fitArtworkFrame, trimElementFrame } = await import(url(trimCode));
test("fitting a frame removes empty area without shrinking or moving the artwork", () => {
  const art = { ...element, x: 10, y: 10, width: 40, height: 80 };
  const trim = fitArtworkFrame(art, { width: 1000, height: 1000 }, 1, { x: 10, y: 0, width: 80, height: 100 });
  assert.deepEqual(trim, { left: 10, top: 25, right: 10, bottom: 25 });
  const next = trimElementFrame(art, trim, 1);
  assert.deepEqual(next.frameCrop, { x: 10, y: 25, width: 80, height: 50 });
  assert.equal(next.width / next.frameCrop.width * 100, 40);
  assert.equal(next.height / next.frameCrop.height * 100, 80);
  assert.equal(next.x - next.width * next.frameCrop.x / next.frameCrop.width, 10);
  assert.equal(next.y - next.height * next.frameCrop.y / next.frameCrop.height, 10);
  const again = trimElementFrame(next, { left: 0, top: 0, right: 0, bottom: 50 }, 1);
  assert.equal(again.frameCrop.height, 25);
  assert.equal(again.y, next.y);
});
